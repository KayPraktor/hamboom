import { effectiveBoardRole } from "@hamboom/auth-core";
import {
  createPgBoardAccessReader,
  listBoardAudience,
  readBoardAccesses,
} from "@hamboom/board-access-db";
import type { CommentAnchor, CreateCommentThreadBody } from "@hamboom/shared-types";
import { randomUUID } from "node:crypto";
import type pg from "pg";

import {
  toComment,
  toCommentThread,
  type CommentRow,
  type CommentThreadRow,
  type MentionRow,
  type UserPublicRow,
} from "../dto.ts";
import { HttpError } from "../errors.ts";
import { withTransaction, type Executor } from "../plugins/db.ts";

/**
 * گفت‌وگو، پیام و منشن — [ADR-074](../../../../ARCHITECTURE_DECISIONS.md#adr-074) و
 * [ADR-078](../../../../ARCHITECTURE_DECISIONS.md#adr-078).
 *
 * ★ ترتیبِ قفل همیشه «اول گفت‌وگو، بعد پیام» است: حذفِ آخرین پیام گفت‌وگو را هم می‌بَرد، و پاسخِ هم‌زمان نباید به گفت‌وگویی بنشیند که دارد
 * می‌رود.
 * ⚠️ P7: متنِ پیام در هیچ پیامِ خطایی نمی‌آید.
 */

/** سقفِ پیام‌های یک بورد؛ همه‌ی گفت‌وگوها یک‌جا خوانده می‌شوند. دو نوشتنِ هم‌زمان ممکن است یکی ردش کنند و این مهم نیست. */
const MAX_BOARD_COMMENTS = 5000;
const MAX_MENTIONS = 20;
const MAX_LISTED_MENTIONS = 50;

const threadNotFound = () => new HttpError(404, "NOT_FOUND", "این گفت‌وگو پیدا نشد.");
const commentNotFound = () => new HttpError(404, "NOT_FOUND", "این پیام پیدا نشد.");

const userJson = (alias: string): string =>
  `jsonb_build_object('id', ${alias}.id, 'display_name', ${alias}.display_name, 'presence_color', ${alias}.presence_color)`;

const COMMENT_ROW_SQL = `
  SELECT c.id, c.thread_id, c.body, c.created_at, c.edited_at, ${userJson("a")} AS author,
         COALESCE((SELECT jsonb_agg(${userJson("mu")} ORDER BY mu.display_name, mu.id)
                     FROM comment_mentions m JOIN users mu ON mu.id = m.user_id
                    WHERE m.comment_id = c.id), '[]') AS mentions
    FROM comments c
    JOIN users a ON a.id = c.author_id`;

const THREAD_ROW_SQL = `
  SELECT t.id, t.board_id, t.anchor_kind, t.element_id, t.anchor_rel_x, t.anchor_rel_y,
         t.anchor_x, t.anchor_y, t.created_at, t.resolved_at,
         ${userJson("cu")} AS creator,
         CASE WHEN ru.id IS NULL THEN NULL ELSE ${userJson("ru")} END AS resolver
    FROM comment_threads t
    JOIN users cu ON cu.id = t.created_by
    LEFT JOIN users ru ON ru.id = t.resolved_by`;

/** گفت‌وگوهای یک بورد، قدیمی‌ترین اول. */
export async function listThreads(db: Executor, boardId: string) {
  return readThreads(db, "t.board_id = $1", boardId);
}

async function readThread(db: Executor, threadId: string) {
  const [thread] = await readThreads(db, "t.id = $1", threadId);
  if (thread === undefined) throw threadNotFound();
  return thread;
}

async function readThreads(db: Executor, where: string, id: string) {
  const threads = await db.query<CommentThreadRow>(
    `${THREAD_ROW_SQL} WHERE ${where} ORDER BY t.created_at, t.id`,
    [id],
  );
  const comments = await db.query<CommentRow>(
    `${COMMENT_ROW_SQL} JOIN comment_threads t ON t.id = c.thread_id
      WHERE ${where} ORDER BY c.created_at, c.id`,
    [id],
  );
  const byThread = new Map<string, CommentRow[]>();
  for (const c of comments.rows) {
    const own = byThread.get(c.thread_id);
    if (own === undefined) byThread.set(c.thread_id, [c]);
    else own.push(c);
  }
  // گفت‌وگویی که بینِ دو کوئری حذف شده پیامی ندارد؛ آن را نشان نمی‌دهیم.
  return threads.rows.flatMap((t) => {
    const own = byThread.get(t.id);
    return own === undefined ? [] : [toCommentThread(t, own)];
  });
}

async function readComment(db: Executor, commentId: string) {
  const { rows } = await db.query<CommentRow>(`${COMMENT_ROW_SQL} WHERE c.id = $1`, [commentId]);
  if (rows[0] === undefined) throw commentNotFound();
  return toComment(rows[0]);
}

export async function createThread(
  pool: pg.Pool,
  boardId: string,
  authorId: string,
  { anchor, body }: CreateCommentThreadBody,
) {
  return withTransaction(pool, async (tx) => {
    const id = randomUUID();
    const stuck: Partial<Extract<CommentAnchor, { kind: "element" }>> =
      anchor.kind === "element" ? anchor : {};
    await tx.query(
      `INSERT INTO comment_threads (id, board_id, anchor_kind, element_id, anchor_rel_x,
                                    anchor_rel_y, anchor_x, anchor_y, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        id,
        boardId,
        anchor.kind,
        stuck.elementId ?? null,
        stuck.relX ?? null,
        stuck.relY ?? null,
        anchor.x,
        anchor.y,
        authorId,
      ],
    );
    await insertComment(tx, boardId, id, authorId, body);
    return readThread(tx, id);
  });
}

export async function replyToThread(
  pool: pg.Pool,
  threadId: string,
  authorId: string,
  body: string,
) {
  return withTransaction(pool, async (tx) => {
    const { rows } = await tx.query<{ board_id: string; resolved: boolean }>(
      `SELECT board_id, (resolved_at IS NOT NULL) AS resolved
         FROM comment_threads WHERE id = $1 FOR UPDATE`,
      [threadId],
    );
    const thread = rows[0];
    if (thread === undefined) throw threadNotFound();
    if (thread.resolved) {
      throw new HttpError(409, "CONFLICT", "این گفت‌وگو حل‌شده است؛ اول دوباره بازش کن.");
    }
    return readComment(tx, await insertComment(tx, thread.board_id, threadId, authorId, body));
  });
}

async function insertComment(
  tx: Executor,
  boardId: string,
  threadId: string,
  authorId: string,
  body: string,
): Promise<string> {
  const { rows } = await tx.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM comments c JOIN comment_threads t ON t.id = c.thread_id
      WHERE t.board_id = $1`,
    [boardId],
  );
  if ((rows[0]?.n ?? 0) >= MAX_BOARD_COMMENTS) {
    throw new HttpError(
      409,
      "CONFLICT",
      "این بورد به سقفِ ۵۰۰۰ پیام رسیده است. گفت‌وگوهای قدیمی را حذف کن تا جا باز شود.",
    );
  }
  const id = randomUUID();
  await tx.query("INSERT INTO comments (id, thread_id, author_id, body) VALUES ($1, $2, $3, $4)", [
    id,
    threadId,
    authorId,
    body,
  ]);
  await syncMentions(tx, boardId, id, authorId, body);
  return id;
}

export async function editComment(
  pool: pg.Pool,
  boardId: string,
  commentId: string,
  authorId: string,
  body: string,
) {
  return withTransaction(pool, async (tx) => {
    const { rowCount } = await tx.query(
      "UPDATE comments SET body = $2, edited_at = now() WHERE id = $1",
      [commentId, body],
    );
    if (rowCount === 0) throw commentNotFound();
    await syncMentions(tx, boardId, commentId, authorId, body);
    return readComment(tx, commentId);
  });
}

/** پیام واقعاً پاک می‌شود، و گفت‌وگویی که پیامی برایش نمانده هم. */
export async function deleteComment(
  pool: pg.Pool,
  threadId: string,
  commentId: string,
): Promise<void> {
  await withTransaction(pool, async (tx) => {
    await tx.query("SELECT 1 FROM comment_threads WHERE id = $1 FOR UPDATE", [threadId]);
    await tx.query("DELETE FROM comments WHERE id = $1", [commentId]);
    await tx.query(
      `DELETE FROM comment_threads t
        WHERE t.id = $1 AND NOT EXISTS (SELECT 1 FROM comments c WHERE c.thread_id = t.id)`,
      [threadId],
    );
  });
}

export async function setThreadResolved(
  pool: pg.Pool,
  threadId: string,
  userId: string,
  resolved: boolean,
) {
  if (resolved) {
    // حل‌شده‌ی دوباره نامِ نفرِ اول را عوض نمی‌کند.
    await pool.query(
      "UPDATE comment_threads SET resolved_at = now(), resolved_by = $2 WHERE id = $1 AND resolved_at IS NULL",
      [threadId, userId],
    );
  } else {
    await pool.query(
      "UPDATE comment_threads SET resolved_at = NULL, resolved_by = NULL WHERE id = $1",
      [threadId],
    );
  }
  return readThread(pool, threadId);
}

// ── اجازه ────────────────────────────────────────────────────────────────

export interface CommentTarget {
  boardId: string;
  threadId: string;
  authorId: string | null;
  isBoardOwner: boolean;
}

/**
 * گفت‌وگو (یا پیام) را برای کسی که رویش **کاری** می‌کند پیدا می‌کند: کامنت‌گذار یا بالاتر.
 *
 * ★ کسی که به بوردش راه ندارد همان ۴۰۴ِ گفت‌وگوی ناموجود را می‌گیرد؛ وگرنه شناسه لو می‌داد که گفت‌وگویی هست.
 */
export async function requireCommentTarget(
  db: Executor,
  sub: string,
  target: { threadId: string } | { commentId: string },
): Promise<CommentTarget> {
  const byComment = "commentId" in target;
  const { rows } = await db.query<{
    board_id: string;
    thread_id: string;
    author_id: string | null;
  }>(
    byComment
      ? `SELECT t.board_id, t.id AS thread_id, c.author_id
           FROM comments c JOIN comment_threads t ON t.id = c.thread_id WHERE c.id = $1`
      : "SELECT board_id, id AS thread_id, NULL AS author_id FROM comment_threads WHERE id = $1",
    [byComment ? target.commentId : target.threadId],
  );
  const row = rows[0];
  const access =
    row === undefined ? null : await createPgBoardAccessReader(db).read(sub, row.board_id);
  const role = access === null ? null : effectiveBoardRole(access);
  if (row === undefined || role === null) throw byComment ? commentNotFound() : threadNotFound();
  if (role === "viewer") throw new HttpError(403, "FORBIDDEN", "دسترسیِ کافی نداری.");
  return {
    boardId: row.board_id,
    threadId: row.thread_id,
    authorId: row.author_id,
    isBoardOwner: role === "owner",
  };
}

// ── منشن ─────────────────────────────────────────────────────────────────

/** شناسه‌های `<@uuid>` در متن، هر کدام یک بار. */
export function parseMentions(body: string): string[] {
  const found = body.matchAll(
    /<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/gi,
  );
  return [...new Set([...found].map((m) => m[1]!.toLowerCase()))];
}

/**
 * کسانی که این نفر می‌تواند منشن کند: دارندگانِ دسترسی به بورد. staff به‌خاطرِ staffبودن حساب نمی‌شود.
 *
 * ★ کسی که خودش فقط با لینک آمده، بقیه‌ی مهمان‌های لینک را نمی‌بیند مگر پیامی گذاشته باشند؛ وگرنه لینکِ عمومی فهرستِ نامِ همه‌ی
 * بازکننده‌هایش بود.
 */
export async function listMentionable(
  db: Executor,
  boardId: string,
  requesterId: string,
): Promise<UserPublicRow[]> {
  const audience = (await listBoardAudience(db, boardId)).filter(
    (m) => effectiveBoardRole({ ...m.access, isStaff: false }) !== null,
  );
  const requester = audience.find((m) => m.id === requesterId);
  const isGuest =
    requester === undefined ||
    effectiveBoardRole({ ...requester.access, isStaff: false, hasValidLink: false }) === null;
  if (!isGuest) return audience;

  const { rows } = await db.query<{ author_id: string }>(
    `SELECT DISTINCT c.author_id FROM comments c JOIN comment_threads t ON t.id = c.thread_id
      WHERE t.board_id = $1`,
    [boardId],
  );
  const authors = new Set(rows.map((r) => r.author_id));
  return audience.filter(
    (m) =>
      m.id === requesterId ||
      m.access.isBoardOwner ||
      m.access.directRole !== null ||
      authors.has(m.id),
  );
}

/**
 * ردیف‌های منشنِ یک پیام را با متنش یکی می‌کند.
 *
 * ★ فقط منشنِ **تازه** سنجیده می‌شود: ویرایشِ یک غلطِ تایپی نباید رد شود چون کسی که قبلاً منشن شده دیگر دسترسی ندارد. جوابِ رد برای
 * «دسترسی ندارد» و «وجود ندارد» یکی است.
 */
async function syncMentions(
  tx: Executor,
  boardId: string,
  commentId: string,
  authorId: string,
  body: string,
): Promise<void> {
  const wanted = parseMentions(body);
  if (wanted.length > MAX_MENTIONS) {
    throw new HttpError(400, "VALIDATION_ERROR", "در یک پیام حداکثر ۲۰ نفر را می‌شود منشن کرد.");
  }
  const { rows } = await tx.query<{ user_id: string }>(
    "SELECT user_id FROM comment_mentions WHERE comment_id = $1",
    [commentId],
  );
  const existing = new Set(rows.map((r) => r.user_id));
  const added = wanted.filter((id) => !existing.has(id));
  if (added.length > 0) {
    const allowed = new Set((await listMentionable(tx, boardId, authorId)).map((u) => u.id));
    if (!added.every((id) => allowed.has(id))) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "یکی از کسانی که منشن کرده‌ای به این بورد دسترسی ندارد.",
      );
    }
  }
  await tx.query(
    "DELETE FROM comment_mentions WHERE comment_id = $1 AND user_id <> ALL($2::uuid[])",
    [commentId, wanted],
  );
  // منشنِ خود از همان اول خوانده‌شده است.
  await tx.query(
    `INSERT INTO comment_mentions (comment_id, user_id, read_at)
     SELECT $1, id, CASE WHEN id = $3 THEN now() END FROM unnest($2::uuid[]) AS id`,
    [commentId, added, authorId],
  );
}

/**
 * «منشن‌های من»: تازه‌ترین‌ها و شمارِ خوانده‌نشده‌ها، فقط از بوردهایی که **همین حالا** به آن‌ها راه دارم.
 *
 * ★ متنِ پیام محتوای بورد است؛ کسی که از بورد بیرون رفته نباید از این راه بخواندش. دیدِ پشتیبانیِ staff هم این‌جا حساب نیست.
 */
export async function listMyMentions(
  db: Executor,
  userId: string,
): Promise<{ rows: MentionRow[]; unread: number }> {
  const boards = await db.query<{ board_id: string }>(
    `SELECT DISTINCT t.board_id FROM comment_mentions m
       JOIN comments c ON c.id = m.comment_id
       JOIN comment_threads t ON t.id = c.thread_id
      WHERE m.user_id = $1`,
    [userId],
  );
  const accesses = await readBoardAccesses(
    db,
    userId,
    boards.rows.map((r) => r.board_id),
  );
  const open = [...accesses]
    .filter(([, access]) => effectiveBoardRole({ ...access, isStaff: false }) !== null)
    .map(([id]) => id);

  const { rows } = await db.query<MentionRow & { unread: number }>(
    `SELECT x.*, t.board_id, b.title AS board_title, mine.read_at,
            (count(*) FILTER (WHERE mine.read_at IS NULL) OVER ())::int AS unread
       FROM comment_mentions mine
       JOIN (${COMMENT_ROW_SQL}) x ON x.id = mine.comment_id
       JOIN comment_threads t ON t.id = x.thread_id
       JOIN boards b ON b.id = t.board_id
      WHERE mine.user_id = $1 AND t.board_id = ANY($2::uuid[])
      ORDER BY x.created_at DESC, x.id DESC
      LIMIT ${MAX_LISTED_MENTIONS}`,
    [userId, open],
  );
  return { rows, unread: rows[0]?.unread ?? 0 };
}

export async function markMentionsRead(
  db: Executor,
  userId: string,
  threadId: string | undefined,
): Promise<void> {
  await db.query(
    `UPDATE comment_mentions SET read_at = now()
      WHERE user_id = $1 AND read_at IS NULL
        AND ($2::uuid IS NULL OR comment_id IN (SELECT id FROM comments WHERE thread_id = $2))`,
    [userId, threadId ?? null],
  );
}
