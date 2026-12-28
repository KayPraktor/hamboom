import { effectiveBoardRole, signRtToken } from "@hamboom/auth-core";
import { createPgBoardAccessReader } from "@hamboom/board-access-db";
import {
  pageQuery,
  type BoardAccessMode,
  type BoardRole,
  type BoardSummary,
  type TeamRole,
} from "@hamboom/shared-types";
import type { ObjectStore } from "@hamboom/storage";
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { randomUUID } from "node:crypto";
import type pg from "pg";

import { auditActor } from "../audit.ts";
import { requireSub } from "../auth-guard.ts";
import {
  BOARD_FULL_SELECT,
  toBoard,
  toBoardSummary,
  type BoardRow,
  type BoardSummaryRow,
} from "../dto.ts";
import { HttpError } from "../errors.ts";
import { withTransaction } from "../plugins/db.ts";
import { assertUuid, createBoardBody, parseBody, patchBoardBody } from "../schemas.ts";
import {
  assertDeletedBoardOwner,
  isStaffOnlyAccess,
  recordSupportView,
  requireBoardRole,
} from "../services/boards.ts";
import { readBoardContent, readTemplate, writeBoardContent } from "../services/board-copy.ts";
import { assertQuota } from "../services/quota.ts";
import { decodeTimeCursor, encodeTimeCursor } from "../time-cursor.ts";

export interface BoardRouteDeps {
  pool: pg.Pool;
  requireAuth: preHandlerHookHandler;
  /** رازِ HS256 و TTLِ rt-token — برای endpointِ پورتِ چهارم. */
  secret: Uint8Array;
  rtTokenTtlSeconds: number;
  /** ObjectStoreِ باکتِ snapshots — بوتِ سریعِ بورد (`GET /boards/:id/snapshot`). */
  snapshots: ObjectStore;
}

const COPY_SUFFIX = " (کپی)";
/** `boards.title` حداکثر ۲۰۰ نویسه است؛ پسوند باید داخلِ همان جا شود. */
const copyTitle = (title: string): string =>
  [...title].slice(0, 200 - COPY_SUFFIX.length).join("") + COPY_SUFFIX;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function registerBoardRoutes(app: FastifyInstance, deps: BoardRouteDeps): void {
  // ── لیستِ بوردهای در دسترسِ کاربر ───────────────────────────────────
  // ★ همان گیتینگِ effectiveBoardRole: مالک · عضوِ مستقیمِ بورد · عضوِ تیم فقط اگر access_mode='team'.
  // ★ صفحه‌به‌صفحه (PLAN §۵): `nextCursor` یعنی بوردهای دیگری هم هست. ترتیب با هر کار عوض می‌شود، پس فهرستِ کامل را
  //   فقط کسی دارد که همه‌ی صفحه‌ها را پشتِ هم گرفته باشد.
  app.get("/boards", { preHandler: deps.requireAuth }, async (req) => {
    const sub = requireSub(req);
    const query = req.query as {
      q?: string;
      folderId?: string;
      favorite?: string;
      trashed?: string;
    };
    // ★ سطلِ بازیافت: تنها راهِ *لیست‌کردنِ* بوردهای حذف‌شده. فقط بوردهایی که کاربر
    //   می‌تواند بازیابی کند (مالک) — همان تعریفِ مالکیتِ `assertDeletedBoardOwner`.
    const trashed = query.trashed === "true";
    const { limit, cursor } = parseBody(pageQuery, req.query);

    const params: unknown[] = [sub];
    const filters: string[] = [];
    if (typeof query.q === "string" && query.q.trim().length > 0) {
      params.push(`%${query.q.trim()}%`);
      filters.push(`b.title ILIKE $${params.length}`); // ایندکسِ gin_trgm (jestجوی فارسی عنوان)
    }
    if (typeof query.folderId === "string") {
      assertUuid(query.folderId, "folderId");
      params.push(query.folderId);
      filters.push(`b.folder_id = $${params.length}`);
    }
    if (cursor !== undefined) {
      const after = decodeTimeCursor(cursor);
      if (after === null) throw new HttpError(400, "VALIDATION_ERROR", "cursor نامعتبر است.");
      params.push(after.at, after.id);
      filters.push(
        `(b.last_activity_at, b.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`,
      );
    }
    params.push(limit + 1); // یکی بیشتر، فقط برای «باز هم هست؟»
    // ?favorite=true → فقط نشان‌شده‌ها (JOINِ داخلی)؛ وگرنه همه، با پرچمِ is_favorite.
    const favoriteJoin =
      query.favorite === "true"
        ? "JOIN board_favorites fav ON fav.board_id = b.id AND fav.user_id = $1"
        : "LEFT JOIN board_favorites fav ON fav.board_id = b.id AND fav.user_id = $1";

    // بوردِ زنده: `deleted_at IS NULL` + گیتِ effectiveBoardRole (مالک/عضوِ مستقیم/عضوِ تیمِ team-access).
    // سطل: `deleted_at IS NOT NULL` + گیتِ owner (created_by یا board_members.role='owner').
    const deletionPredicate = trashed ? "b.deleted_at IS NOT NULL" : "b.deleted_at IS NULL";
    const accessPredicate = trashed
      ? "(b.created_by = $1 OR bm.role = 'owner')"
      : "(b.created_by = $1 OR bm.user_id IS NOT NULL OR (b.access_mode = 'team' AND tm.user_id IS NOT NULL))";

    // ★ ورودی‌های effectiveBoardRole per-row می‌آیند تا myRoleِ هر بورد در JS (بی‌کوئریِ اضافه) حساب شود
    //   — همان تابعِ مشترکِ auth-core (یک منبعِ حقیقتِ دسترسی، ADR-012).
    const { rows } = await deps.pool.query<
      BoardSummaryRow & {
        access_mode: BoardAccessMode;
        is_board_owner: boolean;
        is_staff: boolean | null;
        user_status: string | null;
        direct_role: BoardRole | null;
        team_role: TeamRole | null;
        has_valid_link: boolean;
        activity_cursor: string;
      }
    >(
      `SELECT DISTINCT b.id, b.title, b.folder_id, b.last_activity_at,
              b.last_activity_at::text AS activity_cursor,
              (fav.board_id IS NOT NULL) AS is_favorite,
              b.access_mode, (b.created_by = $1) AS is_board_owner, u.is_staff, u.status AS user_status,
              bm.role AS direct_role, tm.role AS team_role,
              (lg.link_token_hash IS NOT NULL AND b.link_token_hash IS NOT NULL
               AND lg.link_token_hash = b.link_token_hash) AS has_valid_link
         FROM boards b
         LEFT JOIN users u              ON u.id = $1
         LEFT JOIN team_members tm      ON tm.team_id  = b.team_id AND tm.user_id = $1
         LEFT JOIN board_members bm     ON bm.board_id = b.id      AND bm.user_id = $1
         LEFT JOIN board_link_grants lg ON lg.board_id = b.id      AND lg.user_id = $1
         ${favoriteJoin}
        WHERE ${deletionPredicate}
          AND ${accessPredicate}
          ${filters.length > 0 ? `AND ${filters.join(" AND ")}` : ""}
        ORDER BY b.last_activity_at DESC, b.id DESC
        LIMIT $${params.length}`,
      params,
    );
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const boards = page
      .map((r) => {
        // در سطل همه مالک‌اند (گیتِ owner بالا)؛ نقشِ 'owner' بدونِ کوئریِ اضافه.
        const role: BoardRole | null = trashed
          ? "owner"
          : effectiveBoardRole({
              isStaff: r.is_staff ?? false,
              isSuspended: r.user_status === "suspended", // ★ M6 ۵٫۲ — همان reader، همین‌جا inline
              isBoardOwner: r.is_board_owner,
              accessMode: r.access_mode,
              directRole: r.direct_role,
              teamRole: r.team_role,
              hasValidLink: r.has_valid_link,
            });
        return role === null ? null : toBoardSummary(r, role);
      })
      .filter((b): b is BoardSummary => b !== null);
    const nextCursor =
      rows.length > limit && last ? encodeTimeCursor(last.activity_cursor, last.id) : null;
    return { boards, nextCursor };
  });

  // ── ساختِ بورد (editor+ در تیم) ─────────────────────────────────────
  app.post("/boards", { preHandler: deps.requireAuth }, async (req) => {
    const sub = requireSub(req);
    const { title, teamId: requestedTeamId, templateId } = parseBody(createBoardBody, req.body);
    const template =
      templateId === undefined ? null : await readTemplate(deps.pool, deps.snapshots, templateId);

    const board = await withTransaction(deps.pool, async (tx) => {
      // تیم: یا داده‌شده (با بررسیِ عضویت) یا فضای شخصیِ کاربر.
      let teamId: string;
      if (requestedTeamId !== undefined) {
        const m = await tx.query("SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2", [
          requestedTeamId,
          sub,
        ]);
        if (m.rows.length === 0) throw new HttpError(403, "FORBIDDEN", "عضوِ این تیم نیستید.");
        teamId = requestedTeamId;
      } else {
        const t = await tx.query<{ id: string }>(
          "SELECT id FROM teams WHERE owner_user_id = $1 AND is_personal = true AND deleted_at IS NULL LIMIT 1",
          [sub],
        );
        if (t.rows.length === 0) throw new HttpError(404, "TEAM_NOT_FOUND", "فضای شخصی یافت نشد.");
        teamId = t.rows[0]!.id;
      }

      // ★★ گیتِ ظرفیت — **داخلِ همان تراکنش** و بعد از تعیینِ تیم (ADR-053). ردیفِ تیم را
      //    قفل می‌کند، پس دو ساختِ هم‌زمان روی آخرین ظرفیت هر دو رد نمی‌شوند.
      await assertQuota(tx, teamId, "boards");

      // ★ ساختِ بورد تک‌ردیفی است: `created_by` مالک را در همان INSERT تعیین می‌کند → بوردِ بی‌مالک ناممکن.
      const boardId = randomUUID();
      const boardTitle = title ?? template?.title;
      if (boardTitle !== undefined) {
        await tx.query(
          "INSERT INTO boards (id, team_id, created_by, template_id, title) VALUES ($1, $2, $3, $4, $5)",
          [boardId, teamId, sub, templateId ?? null, boardTitle],
        );
      } else {
        await tx.query("INSERT INTO boards (id, team_id, created_by) VALUES ($1, $2, $3)", [
          boardId,
          teamId,
          sub,
        ]);
      }
      if (template !== null) {
        await writeBoardContent(tx, { boardId, teamId, userId: sub }, template.content);
      }

      const { rows } = await tx.query<BoardRow>(BOARD_FULL_SELECT, [sub, boardId]);
      return toBoard(rows[0]!, "owner"); // سازنده مالک است
    });

    return board;
  });

  // ── خواندنِ بورد (viewer+، نقشِ موثر) ────────────────────────────────
  app.get("/boards/:id", { preHandler: deps.requireAuth }, async (req) => {
    const sub = requireSub(req);
    const { id } = req.params as { id: string };

    // ★ یافته‌ی M2 #۱: شناسه‌ی بدشکل کدِ **خودش** را دارد، نه FORBIDDENِ گنگ.
    if (!UUID_RE.test(id)) {
      throw new HttpError(400, "BOARD_ID_MALFORMED", "شناسه‌ی بورد بدشکل است.");
    }

    const input = await createPgBoardAccessReader(deps.pool).read(sub, id);
    if (input === null) throw new HttpError(404, "BOARD_NOT_FOUND", "بورد یافت نشد.");

    const role = effectiveBoardRole(input);
    if (role === null) throw new HttpError(403, "FORBIDDEN", "به این بورد دسترسی ندارید.");
    // ★ M6 ۵٫۳: این مسیر reader را مستقیم می‌خوانَد (نه requireBoardRole) ⇒ نمای پشتیبانی همین‌جا.
    if (isStaffOnlyAccess(input)) await recordSupportView(deps.pool, auditActor(req), id);

    const { rows } = await deps.pool.query<BoardRow>(BOARD_FULL_SELECT, [sub, id]);
    if (rows.length === 0) throw new HttpError(404, "BOARD_NOT_FOUND", "بورد یافت نشد.");
    return toBoard(rows[0]!, role);
  });

  // ── snapshotِ بوت (octet-stream از انبار) — viewer+ ──────────────────
  // بایت‌ها در باکتِ snapshots اند، متادیتا در `board_snapshots` (storage_key). کلاینت این را
  // یک‌بار برای بوتِ سریع می‌گیرد و بعد تتمه را از WS همگام می‌کند (ADR-031).
  app.get("/boards/:id/snapshot", { preHandler: deps.requireAuth }, async (req, reply) => {
    const sub = requireSub(req);
    const { id } = req.params as { id: string };
    if (!UUID_RE.test(id)) {
      throw new HttpError(400, "BOARD_ID_MALFORMED", "شناسه‌ی بورد بدشکل است.");
    }
    await requireBoardRole(deps.pool, sub, id, "viewer", auditActor(req));

    const { rows } = await deps.pool.query<{ storage_key: string }>(
      "SELECT storage_key FROM board_snapshots WHERE board_id = $1 ORDER BY seq_upto DESC LIMIT 1",
      [id],
    );
    // بوردی که هنوز فشرده نشده snapshot ندارد — ۲۰۴، و کلاینت از راهِ WS از صفر می‌سازد.
    if (rows.length === 0) return reply.code(204).send();

    const bytes = await deps.snapshots.getObject(rows[0]!.storage_key);
    if (bytes === null) {
      // ردیفِ کاتالوگ هست ولی بایت نیست — با ترتیبِ امنِ compactor نباید رخ دهد. fail-loud در لاگ،
      // ولی تاب‌آور در پاسخ: کلاینت از WS بوت می‌کند تا فایلِ گم‌شده کلِ بورد را نشکند.
      req.log.warn({ boardId: id }, "snapshot catalog row without bytes in store");
      return reply.code(204).send();
    }
    return reply
      .header("content-type", "application/octet-stream")
      .header("cache-control", "no-store")
      .send(Buffer.from(bytes));
  });

  // ── ویرایشِ بورد (editor+) ──────────────────────────────────────────
  app.patch("/boards/:id", { preHandler: deps.requireAuth }, async (req) => {
    const sub = requireSub(req);
    const { id } = req.params as { id: string };
    if (!UUID_RE.test(id))
      throw new HttpError(400, "BOARD_ID_MALFORMED", "شناسه‌ی بورد بدشکل است.");
    const role = await requireBoardRole(deps.pool, sub, id, "editor");
    const { title, folderId } = parseBody(patchBoardBody, req.body);

    if (folderId !== undefined && folderId !== null) {
      const ok = await deps.pool.query(
        `SELECT 1 FROM folders f JOIN boards b ON b.team_id = f.team_id
          WHERE f.id = $1 AND b.id = $2 AND f.deleted_at IS NULL`,
        [folderId, id],
      );
      if (ok.rows.length === 0) {
        throw new HttpError(400, "VALIDATION_ERROR", "فولدرِ مقصد نامعتبر است.");
      }
    }

    const sets: string[] = [];
    const params: unknown[] = [];
    if (title !== undefined) {
      params.push(title);
      sets.push(`title = $${params.length}`);
    }
    if (folderId !== undefined) {
      params.push(folderId); // null → خروج از فولدر
      sets.push(`folder_id = $${params.length}`);
    }
    if (sets.length > 0) {
      params.push(id);
      await deps.pool.query(
        `UPDATE boards SET ${sets.join(", ")}, updated_at = now() WHERE id = $${params.length}`,
        params,
      );
    }
    const { rows } = await deps.pool.query<BoardRow>(BOARD_FULL_SELECT, [sub, id]);
    return toBoard(rows[0]!, role);
  });

  // ── حذفِ نرمِ بورد (owner) ───────────────────────────────────────────
  app.delete("/boards/:id", { preHandler: deps.requireAuth }, async (req, reply) => {
    const sub = requireSub(req);
    const { id } = req.params as { id: string };
    if (!UUID_RE.test(id))
      throw new HttpError(400, "BOARD_ID_MALFORMED", "شناسه‌ی بورد بدشکل است.");
    await requireBoardRole(deps.pool, sub, id, "owner");
    await deps.pool.query("UPDATE boards SET deleted_at = now() WHERE id = $1", [id]);
    return reply.code(204).send();
  });

  // ── بازیابیِ بوردِ حذف‌شده (owner) ───────────────────────────────────
  app.post("/boards/:id/restore", { preHandler: deps.requireAuth }, async (req) => {
    const sub = requireSub(req);
    const { id } = req.params as { id: string };
    if (!UUID_RE.test(id))
      throw new HttpError(400, "BOARD_ID_MALFORMED", "شناسه‌ی بورد بدشکل است.");
    await assertDeletedBoardOwner(deps.pool, sub, id);
    // ★★ **بازیابی هم یک «ساخت» است.** یافته‌ی بازبینیِ فاز ۶: تیمی که به پلنِ کوچک‌تر تنزل
    //    کرده می‌توانست ده‌ها بوردِ سطلِ بازیافت را یکی‌یکی برگردانَد و از سقف رد شود — و چون
    //    سیاستِ M4-D8 «هیچ حذفی» است، سطل یک انبارِ دائمی است.
    return withTransaction(deps.pool, async (tx) => {
      const owner = await tx.query<{ team_id: string }>(
        "SELECT team_id FROM boards WHERE id = $1 FOR UPDATE",
        [id],
      );
      const teamId = owner.rows[0]?.team_id;
      if (teamId === undefined) throw new HttpError(404, "BOARD_NOT_FOUND", "بورد یافت نشد.");
      await assertQuota(tx, teamId, "boards");
      await tx.query("UPDATE boards SET deleted_at = NULL, updated_at = now() WHERE id = $1", [id]);
      const { rows } = await tx.query<BoardRow>(BOARD_FULL_SELECT, [sub, id]);
      return toBoard(rows[0]!, "owner");
    });
  });

  // ── تکثیرِ بورد با محتوا (editor+) — کپیِ تمیز، [ADR-076](../../../../ARCHITECTURE_DECISIONS.md#adr-076) ──
  app.post("/boards/:id/duplicate", { preHandler: deps.requireAuth }, async (req) => {
    const sub = requireSub(req);
    const { id } = req.params as { id: string };
    if (!UUID_RE.test(id))
      throw new HttpError(400, "BOARD_ID_MALFORMED", "شناسه‌ی بورد بدشکل است.");
    await requireBoardRole(deps.pool, sub, id, "editor");
    // ★★ **تکثیر مسیرِ دومِ ساخت است** و تا امروز نه تراکنش داشت نه گیت — و بدتر، فقط نقشِ
    //    **بورد** را می‌سنجید: کسی که با لینکِ `link_edit` به بورد رسیده (بدونِ اینکه هرگز
    //    عضوِ تیم شود) می‌توانست بی‌نهایت بورد در آن تیم بسازد. حالا ظرفیتِ **تیم** گیتش می‌کند.
    const src = await deps.pool.query<{
      team_id: string;
      folder_id: string | null;
      title: string;
      access_mode: BoardAccessMode;
    }>(
      "SELECT team_id, folder_id, title, access_mode FROM boards WHERE id = $1 AND deleted_at IS NULL",
      [id],
    );
    if (src.rows.length === 0) throw new HttpError(404, "BOARD_NOT_FOUND", "بورد یافت نشد.");
    const s = src.rows[0]!;
    // تیمِ پُر پیش از خواندنِ سند رد می‌شود؛ گیتِ واقعی همان است که پایین، داخلِ تراکنشِ ساخت، تکرار می‌شود.
    await withTransaction(deps.pool, (tx) => assertQuota(tx, s.team_id, "boards"));
    const content = await readBoardContent(deps.pool, deps.snapshots, id);

    return withTransaction(deps.pool, async (tx) => {
      await assertQuota(tx, s.team_id, "boards");
      const newId = randomUUID();
      // ★ کپیِ بوردِ خصوصی خصوصی می‌مانَد، وگرنه محتوایش یک‌باره جلوی کلِ تیم باز می‌شد. لینکِ عمومی کپی نمی‌شود.
      const accessMode = s.access_mode === "private" ? "private" : "team";
      await tx.query(
        `INSERT INTO boards (id, team_id, folder_id, title, created_by, access_mode)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [newId, s.team_id, s.folder_id, copyTitle(s.title), sub, accessMode],
      );
      await writeBoardContent(tx, { boardId: newId, teamId: s.team_id, userId: sub }, content);
      const { rows } = await tx.query<BoardRow>(BOARD_FULL_SELECT, [sub, newId]);
      return toBoard(rows[0]!, "owner"); // سازنده‌ی کپی مالک است
    });
  });

  // ── نشان‌کردن / برداشتنِ نشان (viewer+) ──────────────────────────────
  app.post("/boards/:id/favorite", { preHandler: deps.requireAuth }, async (req) => {
    const sub = requireSub(req);
    const { id } = req.params as { id: string };
    if (!UUID_RE.test(id))
      throw new HttpError(400, "BOARD_ID_MALFORMED", "شناسه‌ی بورد بدشکل است.");
    await requireBoardRole(deps.pool, sub, id, "viewer", auditActor(req));
    await deps.pool.query(
      "INSERT INTO board_favorites (user_id, board_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [sub, id],
    );
    return { favorite: true };
  });

  app.delete("/boards/:id/favorite", { preHandler: deps.requireAuth }, async (req) => {
    const sub = requireSub(req);
    const { id } = req.params as { id: string };
    if (!UUID_RE.test(id))
      throw new HttpError(400, "BOARD_ID_MALFORMED", "شناسه‌ی بورد بدشکل است.");
    await requireBoardRole(deps.pool, sub, id, "viewer", auditActor(req));
    await deps.pool.query("DELETE FROM board_favorites WHERE user_id = $1 AND board_id = $2", [
      sub,
      id,
    ]);
    return { favorite: false };
  });

  // ── ★★ توکنِ اتصالِ realtime (پورتِ چهارم؛ [ADR-039](../../../ARCHITECTURE_DECISIONS.md#adr-039)) ──
  // نقشِ **همین‌حالا** (effectiveBoardRole) داخلِ توکن؛ کلاینت برای هر تلاشِ اتصال یکی تازه می‌سازد.
  // realtime همین را با auth-core می‌سنجد (فاز ۷) — همان verifyRtTokenِ مشترک.
  app.get("/boards/:id/rt-token", { preHandler: deps.requireAuth }, async (req) => {
    const sub = requireSub(req);
    const { id } = req.params as { id: string };
    if (!UUID_RE.test(id)) {
      throw new HttpError(400, "BOARD_ID_MALFORMED", "شناسه‌ی بورد بدشکل است.");
    }

    const input = await createPgBoardAccessReader(deps.pool).read(sub, id);
    if (input === null) throw new HttpError(404, "BOARD_NOT_FOUND", "بورد یافت نشد.");
    const role = effectiveBoardRole(input);
    if (role === null) throw new HttpError(403, "FORBIDDEN", "به این بورد دسترسی ندارید.");

    // ★★ نمای پشتیبانی (M6 ۵٫۳، ADR-066 §۱): اگر نقش **فقط** از staff آمده (بدونِ staff هیچ دسترسی
    //    نبود)، همین mint ردیفِ `support.board.view` می‌نویسد — هیچ توکنی برای کاربرِ هدف ساخته نمی‌شود،
    //    staff با توکنِ خودش و نقشِ viewer وارد می‌شود. کلاینت هر ۴۵s توکن می‌گیرد (`authRefreshMs`)
    //    ⇒ ردیف‌ها با پنجره‌ی `SUPPORT_VIEW_WINDOW_MINUTES` de-dupe می‌شوند (یک ردیف = یک بازه‌ی نمایش).
    if (isStaffOnlyAccess(input)) {
      await recordSupportView(deps.pool, auditActor(req), id);
    }

    // ★ signRtToken تنها امضاکننده است؛ `exp` را خودش از ثانیه می‌سازد (قفلِ exp، ADR-011).
    const token = await signRtToken(
      deps.secret,
      { sub, boardId: id, role },
      deps.rtTokenTtlSeconds,
    );
    return { token, expiresIn: deps.rtTokenTtlSeconds };
  });
}
