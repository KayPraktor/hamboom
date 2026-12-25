import type { ObjectStore } from "@hamboom/storage";
import { migrateDocument } from "@hamboom/ydoc-schema";
import { randomUUID } from "node:crypto";
import type pg from "pg";

import { HttpError } from "../errors.ts";
import type { Executor } from "../plugins/db.ts";
import { cleanBoardDoc, openBoardDoc, visibleFileIds, type CopiedFile } from "./board-doc.ts";
import { openLiveBoard } from "./board-source.ts";

/**
 * «بوردِ نو از یک سند» — تنها مسیرِ ساختِ بوردِ باپشتوانه، برای تکثیر و برای قالب
 * ([ADR-076](../../../../ARCHITECTURE_DECISIONS.md#adr-076)).
 *
 * ★ دو نیمه، عمداً جدا: خواندن و بازسازی **بیرونِ** تراکنش (بلابِ S3 و چند صد میلی‌ثانیه CPU نباید قفلِ ردیفِ تیم را نگه دارد)،
 * و نوشتن **داخلِ** تراکنشِ صداکننده، کنارِ گیتِ ظرفیت و ردیفِ بورد.
 */

export interface BoardContent {
  /** سندِ تمیزِ بوردِ نو، آماده‌ی `board_updates`. */
  bytes: Uint8Array;
  /** ردیفِ `files`ِ مبدأ ⇐ شناسه‌ی ردیفِ نو. */
  files: ReadonlyMap<string, CopiedFile>;
}

/** محتوای فعلیِ یک بورد، تمیز و با شناسه‌ی فایلِ نو. چیزی نمی‌نویسد. */
export async function readBoardContent(
  pool: pg.Pool,
  snapshots: ObjectStore,
  boardId: string,
): Promise<BoardContent> {
  const { doc: source } = await openLiveBoard(pool, snapshots, boardId);
  try {
    const files = await ownFiles(pool, boardId, visibleFileIds(source));
    return { bytes: cleanBoardDoc(source, files), files };
  } finally {
    source.destroy();
  }
}

/** یک قالبِ عمومی با محتوایش. قالب تصویر ندارد، پس فایلی هم کپی نمی‌شود. */
export async function readTemplate(
  pool: pg.Pool,
  snapshots: ObjectStore,
  templateId: string,
): Promise<{ title: string; content: BoardContent }> {
  const { rows } = await pool.query<{ title: string; doc_storage_key: string }>(
    "SELECT title, doc_storage_key FROM templates WHERE id = $1 AND is_public AND deleted_at IS NULL",
    [templateId],
  );
  const row = rows[0];
  if (row === undefined) throw new HttpError(404, "NOT_FOUND", "این قالب پیدا نشد.");
  const bytes = await snapshots.getObject(row.doc_storage_key);
  if (bytes === null) {
    throw new HttpError(500, "INTERNAL", "محتوای این قالب در دسترس نیست؛ بورد ساخته نشد.");
  }
  const source = openBoardDoc([bytes]);
  migrateDocument(source);
  try {
    const files = new Map<string, CopiedFile>();
    return { title: row.title, content: { bytes: cleanBoardDoc(source, files), files } };
  } finally {
    source.destroy();
  }
}

/**
 * نوشتنِ محتوا در بوردی که همین تراکنش ساخته.
 *
 * ★ یک ردیفِ `seq=1`، نه شیء در انبار: ردیف با بورد commit یا rollback می‌شود، و هیچ بلابی یتیم نمی‌مانَد. اولین فشرده‌سازی خودش
 * snapshot می‌سازد (سنجیده در M7 گامِ ۲٫۴).
 */
export async function writeBoardContent(
  tx: Executor,
  target: { boardId: string; teamId: string; userId: string },
  content: BoardContent,
): Promise<void> {
  if (content.files.size > 0) {
    const inserted = await tx.query(
      `INSERT INTO files (id, team_id, board_id, uploader_id, bucket, storage_key, mime_type,
                          size_bytes, width, height, sha256, status)
       SELECT m.new_id, $3, $4, $5, f.bucket, f.storage_key, f.mime_type,
              f.size_bytes, f.width, f.height, f.sha256, 'ready'
         FROM files f
         JOIN unnest($1::uuid[], $2::uuid[]) AS m(old_id, new_id) ON m.old_id = f.id
        WHERE f.status = 'ready' AND f.deleted_at IS NULL`,
      [
        [...content.files.keys()],
        [...content.files.values()].map((f) => f.fileId),
        target.teamId,
        target.boardId,
        target.userId,
      ],
    );
    if (inserted.rowCount !== content.files.size) {
      throw new HttpError(409, "CONFLICT", "بورد همین حالا عوض شد؛ دوباره امتحان کن.");
    }
  }
  await tx.query(
    `INSERT INTO board_updates (board_id, seq, payload, byte_size, origin_user_id)
     VALUES ($1, 1, $2, $3, $4)`,
    [target.boardId, Buffer.from(content.bytes), content.bytes.byteLength, target.userId],
  );
}

/**
 * ★★ فقط فایل‌هایی که ردیفشان مالِ **همین بورد** است. شناسه‌ی داخلِ سند را کاربر می‌نویسد؛ اگر به آن اعتماد شود، کسی شناسه‌ی
 * تصویرِ یک بوردِ خصوصی را در بوردِ خودش می‌نویسد، تکثیر می‌کند، و کپی به او دسترسی می‌دهد.
 */
async function ownFiles(
  pool: pg.Pool,
  boardId: string,
  fileIds: readonly string[],
): Promise<ReadonlyMap<string, CopiedFile>> {
  if (fileIds.length === 0) return new Map();
  const { rows } = await pool.query<{ id: string; bucket: string; storage_key: string }>(
    `SELECT id, bucket, storage_key FROM files
      WHERE board_id = $1 AND id::text = ANY($2::text[]) AND status = 'ready' AND deleted_at IS NULL`,
    [boardId, fileIds],
  );
  return new Map(
    rows.map((r) => [r.id, { fileId: randomUUID(), bucket: r.bucket, key: r.storage_key }]),
  );
}
