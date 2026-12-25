import type { ObjectStore } from "@hamboom/storage";
import { migrateDocument } from "@hamboom/ydoc-schema";
import type pg from "pg";
import type * as Y from "yjs";

import { HttpError } from "../errors.ts";
import { IncompleteBoardDocError, openBoardDoc } from "./board-doc.ts";

/**
 * سندِ فعلیِ یک بورد، خوانده از دیتابیس و انبار و نه از realtime — برای تکثیر
 * ([ADR-076](../../../../ARCHITECTURE_DECISIONS.md#adr-076)) و ثبتِ نسخه ([ADR-077](../../../../ARCHITECTURE_DECISIONS.md#adr-077)).
 */

/**
 * سقفِ بایتِ خواندنی. سندِ باز ~۲۰ برابرِ بایتش حافظه می‌گیرد (`docs/realtime-baseline.md`) و api کنارِ بقیه روی یک VMِ کوچک است؛
 * ۱۶MB یعنی ~۲۰هزار عنصر، چهار برابرِ بزرگ‌ترین بوردی که سنجیده‌ایم.
 */
const MAX_SOURCE_BYTES = 16 * 1024 * 1024;

/** فشرده‌سازی بلابِ قدیمی را پیش از ردیفش پاک می‌کند؛ یک بار دوباره‌خواندن معمولاً ردیفِ تازه را می‌دهد. */
const READ_ATTEMPTS = 3;

const unreadable = (): HttpError =>
  new HttpError(500, "INTERNAL", "محتوای این بورد الان کامل خوانده نشد؛ دوباره امتحان کن.");

/** سندِ کاملِ بورد و `seq`ی که تا آن را در خود دارد. صداکننده باید `doc.destroy()` کند. */
export async function openLiveBoard(
  pool: pg.Pool,
  snapshots: ObjectStore,
  boardId: string,
): Promise<{ doc: Y.Doc; seqUpto: number }> {
  const { parts, seqUpto } = await readParts(pool, snapshots, boardId);
  let doc: Y.Doc;
  try {
    doc = openBoardDoc(parts);
  } catch (error) {
    if (error instanceof IncompleteBoardDocError) throw unreadable();
    throw error;
  }
  // سندِ تهی migration نمی‌خواهد؛ همان قاعده‌ی بارگذاریِ realtime.
  if (doc.store.clients.size > 0) migrateDocument(doc);
  return { doc, seqUpto };
}

/** آخرین snapshot و دنباله‌ی لاگش، از **یک** دستورِ SQL تا فشرده‌سازیِ هم‌زمان بینشان نیفتد. */
async function readParts(
  pool: pg.Pool,
  snapshots: ObjectStore,
  boardId: string,
): Promise<{ parts: Uint8Array[]; seqUpto: number }> {
  const size = await pool.query<{ bytes: number }>(
    `SELECT (COALESCE((SELECT byte_size FROM board_snapshots WHERE board_id = $1
                        ORDER BY seq_upto DESC LIMIT 1), 0)
           + COALESCE((SELECT sum(byte_size) FROM board_updates WHERE board_id = $1), 0))::bigint AS bytes`,
    [boardId],
  );
  if ((size.rows[0]?.bytes ?? 0) > MAX_SOURCE_BYTES) {
    throw new HttpError(409, "CONFLICT", "این بورد برای این کار خیلی بزرگ است.");
  }

  for (let attempt = 0; attempt < READ_ATTEMPTS; attempt++) {
    const { rows } = await pool.query<{
      storage_key: string | null;
      seq: number | null;
      payload: Buffer | null;
    }>(
      `SELECT s.storage_key, COALESCE(u.seq, s.seq_upto) AS seq, u.payload
         FROM (VALUES (1)) AS one
         LEFT JOIN LATERAL (SELECT storage_key, seq_upto FROM board_snapshots
                             WHERE board_id = $1 ORDER BY seq_upto DESC LIMIT 1) s ON true
         LEFT JOIN board_updates u ON u.board_id = $1 AND u.seq > COALESCE(s.seq_upto, 0)
        ORDER BY u.seq`,
      [boardId],
    );
    const updates = rows.flatMap((r) => (r.payload === null ? [] : [r.payload]));
    const seqUpto = rows.at(-1)?.seq ?? 0;
    const key = rows[0]?.storage_key ?? null;
    if (key === null) return { parts: updates, seqUpto };
    const snapshot = await snapshots.getObject(key);
    if (snapshot !== null) return { parts: [snapshot, ...updates], seqUpto };
  }
  throw unreadable();
}
