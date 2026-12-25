import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import type pg from "pg";

import { auditActor } from "../audit.ts";
import { requireSub } from "../auth-guard.ts";
import { toMention, toUserPublic } from "../dto.ts";
import { HttpError } from "../errors.ts";
import {
  assertUuid,
  commentTextBody,
  createCommentThreadBody,
  parseBody,
  readMentionsBody,
} from "../schemas.ts";
import { requireBoardRole } from "../services/boards.ts";
import {
  createThread,
  deleteComment,
  editComment,
  listMentionable,
  listMyMentions,
  listThreads,
  markMentionsRead,
  replyToThread,
  requireCommentTarget,
  setThreadResolved,
} from "../services/comments.ts";

export interface CommentRouteDeps {
  pool: pg.Pool;
  requireAuth: preHandlerHookHandler;
}

/**
 * کامنت و منشن — [ADR-078](../../../../ARCHITECTURE_DECISIONS.md#adr-078).
 *
 * خواندن viewer+ · نوشتن commenter+ · متنِ هر پیام فقط با نویسنده‌اش · حذف با نویسنده یا مالکِ بورد (تصمیمِ مالک).
 */
export function registerCommentRoutes(
  app: FastifyInstance,
  { pool, requireAuth: preHandler }: CommentRouteDeps,
): void {
  const boardAs = async (
    req: FastifyRequest,
    min: "viewer" | "commenter",
  ): Promise<{ sub: string; id: string }> => {
    const sub = requireSub(req);
    const { id } = req.params as { id: string };
    assertUuid(id, "شناسه‌ی بورد", "BOARD_ID_MALFORMED");
    await requireBoardRole(pool, sub, id, min, auditActor(req));
    return { sub, id };
  };

  app.get("/boards/:id/threads", { preHandler }, async (req) => {
    const { id } = await boardAs(req, "viewer");
    return { threads: await listThreads(pool, id) };
  });

  app.post("/boards/:id/threads", { preHandler }, async (req) => {
    const { sub, id } = await boardAs(req, "commenter");
    return createThread(pool, id, sub, parseBody(createCommentThreadBody, req.body));
  });

  app.get("/boards/:id/mentionable", { preHandler }, async (req) => {
    const { sub, id } = await boardAs(req, "commenter");
    return { users: (await listMentionable(pool, id, sub)).map(toUserPublic) };
  });

  // ── روی یک گفت‌وگو ──────────────────────────────────────────────────
  const threadOf = async (req: FastifyRequest): Promise<{ sub: string; threadId: string }> => {
    const sub = requireSub(req);
    const { threadId } = req.params as { threadId: string };
    assertUuid(threadId, "شناسه‌ی گفت‌وگو");
    await requireCommentTarget(pool, sub, { threadId });
    return { sub, threadId };
  };

  app.post("/threads/:threadId/comments", { preHandler }, async (req) => {
    const { sub, threadId } = await threadOf(req);
    return replyToThread(pool, threadId, sub, parseBody(commentTextBody, req.body).body);
  });

  app.post("/threads/:threadId/resolve", { preHandler }, async (req) => {
    const { sub, threadId } = await threadOf(req);
    return setThreadResolved(pool, threadId, sub, true);
  });

  app.post("/threads/:threadId/unresolve", { preHandler }, async (req) => {
    const { sub, threadId } = await threadOf(req);
    return setThreadResolved(pool, threadId, sub, false);
  });

  // ── روی یک پیام ─────────────────────────────────────────────────────
  const commentOf = async (req: FastifyRequest) => {
    const sub = requireSub(req);
    const { commentId } = req.params as { commentId: string };
    assertUuid(commentId, "شناسه‌ی پیام");
    return { sub, commentId, target: await requireCommentTarget(pool, sub, { commentId }) };
  };

  app.patch("/comments/:commentId", { preHandler }, async (req) => {
    const { sub, commentId, target } = await commentOf(req);
    if (target.authorId !== sub) {
      throw new HttpError(403, "FORBIDDEN", "فقط نویسنده می‌تواند پیامش را ویرایش کند.");
    }
    const { body } = parseBody(commentTextBody, req.body);
    return editComment(pool, target.boardId, commentId, sub, body);
  });

  app.delete("/comments/:commentId", { preHandler }, async (req, reply) => {
    const { sub, commentId, target } = await commentOf(req);
    if (target.authorId !== sub && !target.isBoardOwner) {
      throw new HttpError(403, "FORBIDDEN", "فقط نویسنده یا مالکِ بورد می‌تواند پیام را حذف کند.");
    }
    await deleteComment(pool, target.threadId, commentId);
    return reply.code(204).send();
  });

  // ── منشن‌های من ─────────────────────────────────────────────────────
  app.get("/me/mentions", { preHandler }, async (req) => {
    const { rows, unread } = await listMyMentions(pool, requireSub(req));
    return { items: rows.map(toMention), unread };
  });

  app.post("/me/mentions/read", { preHandler }, async (req, reply) => {
    const { threadId } = parseBody(readMentionsBody, req.body);
    await markMentionsRead(pool, requireSub(req), threadId);
    return reply.code(204).send();
  });
}
