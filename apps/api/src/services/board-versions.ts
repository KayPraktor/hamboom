import type { BoardVersionKind, CreateBoardVersionBody } from "@hamboom/shared-types";
import type { ObjectStore } from "@hamboom/storage";
import { randomUUID } from "node:crypto";
import type pg from "pg";
import * as Y from "yjs";

import { TEAM_BILLING_JOINS, type BoardVersionRow } from "../dto.ts";
import { HttpError } from "../errors.ts";
import type { Executor } from "../plugins/db.ts";
import { cleanBoardDoc } from "./board-doc.ts";
import { openLiveBoard } from "./board-source.ts";

/**
 * تاریخچه‌ی نسخه — [ADR-073](../../../../ARCHITECTURE_DECISIONS.md#adr-073) و
 * [ADR-077](../../../../ARCHITECTURE_DECISIONS.md#adr-077).
 *
 * ★ هر نسخه فایلِ **خودش** را دارد: فشرده‌سازی snapshotهای کهنه‌ی بورد را پاک می‌کند، پس اشاره به آن‌ها یعنی نسخه‌ای که دیگر باز نمی‌شود.
 * ★ محتوایش بازسازیِ تمیز است (متنِ حذف‌شده در آن نیست)، با همان شناسه‌ی فایلِ تصویرها چون به همین بورد برمی‌گردد.
 */

/** پیشوندِ فایلِ نسخه‌ها در باکتِ snapshots؛ snapshotِ بورد با `<boardId>/` و قالب با `templates/` شروع می‌شود. */
export const VERSION_PREFIX = "versions/";

/** سقفِ نسخه‌هایی که کاربر می‌سازد، برای هر بورد؛ جلوی پُرکردنِ انبار با یک حلقه را می‌گیرد. دو ثبتِ هم‌زمان ممکن است یکی ردش کنند و این مهم نیست. */
const MAX_USER_VERSIONS = 100;

/**
 * ★★ هر نسخه با لحظه‌ی پاک‌شدنش — تنها تعریفِ انقضا؛ api و `infra:purge-versions` هر دو همین را می‌خوانند.
 *
 * مهلت از آمدنِ نسخه‌ی **بعدی** شمرده می‌شود، نه از ساختِ خودش: تا آن لحظه این نسخه وضعِ «همین حالا»ی بورد بوده. اگر از ساختش شمرده
 * می‌شد، بوردی که دو ماه دست نخورده و امروز خراب شده هیچ نسخه‌ی سالمی نداشت. پس آخرین نسخه‌ی هر بورد تاریخِ پاک‌شدن ندارد (`NULL`).
 *
 * `retention_days` مهرِ روزِ ساخت است: تنزلِ پلن مهلتِ وعده‌داده‌شده را کم نمی‌کند، و ارتقا زیادش می‌کند.
 */
export const VERSION_EXPIRY_SQL = `
  SELECT v.id, v.board_id, v.kind, v.label, v.storage_key, v.byte_size, v.created_at, v.created_by,
         lead(v.created_at) OVER (PARTITION BY v.board_id ORDER BY v.created_at, v.id)
           + make_interval(days => GREATEST(v.retention_days, p.version_retention_days)) AS expires_at
    FROM board_versions v
    JOIN boards b ON b.id = v.board_id
    JOIN teams t ON t.id = b.team_id${TEAM_BILLING_JOINS}`;

const LIVE_VERSION = "(e.expires_at IS NULL OR e.expires_at > now())";

const VERSION_ROW_SQL = `
  SELECT e.id, e.kind, e.label, e.created_at, e.expires_at,
         u.id AS creator_id, u.display_name, u.presence_color
    FROM (${VERSION_EXPIRY_SQL} WHERE v.board_id = $1) e
    LEFT JOIN users u ON u.id = e.created_by
   WHERE ${LIVE_VERSION}`;

/** نسخه‌های زنده‌ی یک بورد، تازه‌ترین اول. */
export async function listVersions(pool: pg.Pool, boardId: string): Promise<BoardVersionRow[]> {
  const { rows } = await pool.query<BoardVersionRow>(
    `${VERSION_ROW_SQL} ORDER BY e.created_at DESC, e.id DESC`,
    [boardId],
  );
  return rows;
}

/** بایت‌های یک نسخه. ناموجود، منقضی، و مالِ بوردِ دیگر همه ۴۰۴ اند. */
export async function readVersion(
  pool: pg.Pool,
  snapshots: ObjectStore,
  boardId: string,
  versionId: string,
): Promise<Uint8Array> {
  const { rows } = await pool.query<{ storage_key: string }>(
    `SELECT e.storage_key FROM (${VERSION_EXPIRY_SQL} WHERE v.board_id = $1) e
      WHERE e.id = $2 AND ${LIVE_VERSION}`,
    [boardId, versionId],
  );
  const row = rows[0];
  if (row === undefined) throw new HttpError(404, "NOT_FOUND", "این نسخه پیدا نشد.");
  const bytes = await snapshots.getObject(row.storage_key);
  if (bytes === null) throw new HttpError(500, "INTERNAL", "فایلِ این نسخه در دسترس نیست.");
  return bytes;
}

/** نسخه‌ای که کاربر می‌خواهد: دستی، یا پیش از بازگردانی. */
export async function createUserVersion(
  pool: pg.Pool,
  snapshots: ObjectStore,
  boardId: string,
  userId: string,
  request: CreateBoardVersionBody,
): Promise<BoardVersionRow> {
  const { rows } = await pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM board_versions WHERE board_id = $1 AND kind <> 'auto'",
    [boardId],
  );
  if ((rows[0]?.n ?? 0) >= MAX_USER_VERSIONS) {
    throw new HttpError(
      409,
      "CONFLICT",
      "این بورد ۱۰۰ نسخه‌ی ثبت‌شده دارد. وقتی نسخه‌های قدیمی پاک شوند دوباره می‌شود نسخه ثبت کرد.",
    );
  }
  const id = await saveVersion(pool, snapshots, boardId, {
    kind: request.kind,
    label: request.kind === "manual" ? request.label : null,
    userId,
  });
  const saved = await pool.query<BoardVersionRow>(`${VERSION_ROW_SQL} AND e.id = $2`, [
    boardId,
    id,
  ]);
  const row = saved.rows[0];
  if (row === undefined) throw new HttpError(404, "BOARD_NOT_FOUND", "بورد یافت نشد.");
  return row;
}

/**
 * وضعِ همین حالای بورد را نسخه می‌کند و شناسه‌اش را می‌دهد.
 *
 * ★ اول فایل، بعد ردیف: ردیفِ بی‌فایل نسخه‌ای است که باز نمی‌شود؛ فایلِ بی‌ردیف را جاروبِ هفتگی برمی‌دارد.
 */
export async function saveVersion(
  pool: pg.Pool,
  snapshots: ObjectStore,
  boardId: string,
  version: { kind: BoardVersionKind; label: string | null; userId: string | null },
): Promise<string> {
  const { doc, seqUpto } = await openLiveBoard(pool, snapshots, boardId);
  let bytes: Uint8Array;
  try {
    bytes = cleanBoardDoc(doc, new Map());
  } finally {
    doc.destroy();
  }
  const id = randomUUID();
  const key = `${VERSION_PREFIX}${boardId}/${id}.ybin`;
  await snapshots.putObject(key, bytes, { contentType: "application/octet-stream" });
  await pool.query(
    `INSERT INTO board_versions (id, board_id, kind, label, storage_key, seq_upto, byte_size,
                                 state_vector, retention_days, created_by)
     SELECT $1, b.id, $3, $4, $5, $6, $7, $8, p.version_retention_days, $9
       FROM boards b JOIN teams t ON t.id = b.team_id${TEAM_BILLING_JOINS}
      WHERE b.id = $2`,
    [
      id,
      boardId,
      version.kind,
      version.label,
      key,
      seqUpto,
      bytes.byteLength,
      Buffer.from(Y.encodeStateVectorFromUpdate(bytes)),
      version.userId,
    ],
  );
  return id;
}

/** بوردهای زنده‌ای که بعد از آخرین نسخه‌شان (از هر نوع) چیزی در آن‌ها نوشته شده. */
export async function boardsNeedingVersion(pool: pg.Pool): Promise<string[]> {
  const { rows } = await pool.query<{ id: string }>(
    `SELECT b.id FROM boards b
      WHERE b.deleted_at IS NULL
        AND GREATEST((SELECT max(seq) FROM board_updates WHERE board_id = b.id),
                     (SELECT max(seq_upto) FROM board_snapshots WHERE board_id = b.id))
          > COALESCE((SELECT max(seq_upto) FROM board_versions WHERE board_id = b.id), 0)
      ORDER BY b.id`,
  );
  return rows.map((r) => r.id);
}

/** نسخه‌های منقضی در کلِ دیتابیس: تعداد و حجم. */
export async function countExpiredVersions(
  db: Executor,
): Promise<{ versions: number; bytes: number }> {
  const { rows } = await db.query<{ versions: number; bytes: number }>(
    `SELECT count(*)::int AS versions, COALESCE(sum(e.byte_size), 0)::bigint AS bytes
       FROM (${VERSION_EXPIRY_SQL}) e WHERE NOT ${LIVE_VERSION}`,
  );
  return rows[0]!;
}

/** ردیفِ نسخه‌های منقضی را پاک می‌کند؛ فایلشان یتیم می‌شود و `infra:sweep-orphans` برش می‌دارد. */
export async function deleteExpiredVersions(db: Executor): Promise<number> {
  const { rowCount } = await db.query(
    `DELETE FROM board_versions
      WHERE id IN (SELECT e.id FROM (${VERSION_EXPIRY_SQL}) e WHERE NOT ${LIVE_VERSION})`,
  );
  return rowCount ?? 0;
}
