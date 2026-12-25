import type { ObjectStore } from "@hamboom/storage";
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import type pg from "pg";

import { auditActor } from "../audit.ts";
import { requireSub } from "../auth-guard.ts";
import { toBoardVersion } from "../dto.ts";
import { assertUuid, createBoardVersionBody, parseBody } from "../schemas.ts";
import { requireBoardRole } from "../services/boards.ts";
import { createUserVersion, listVersions, readVersion } from "../services/board-versions.ts";

export interface BoardVersionRouteDeps {
  pool: pg.Pool;
  requireAuth: preHandlerHookHandler;
  snapshots: ObjectStore;
}

/**
 * تاریخچه‌ی نسخه — [ADR-077](../../../../ARCHITECTURE_DECISIONS.md#adr-077).
 *
 * ★★ هر سه مسیر editor+ (تصمیمِ مالک): محتوای قدیمی چیزی را دارد که بعداً از بورد پاک شده، و بیننده فقط بوردِ امروز را باید ببیند.
 * بازگردانی مسیری ندارد: ویرایشِ معمولیِ تبِ خودِ کاربر است ([ADR-073](../../../../ARCHITECTURE_DECISIONS.md#adr-073)).
 */
export function registerBoardVersionRoutes(
  app: FastifyInstance,
  { pool, requireAuth, snapshots }: BoardVersionRouteDeps,
): void {
  const editorOf = async (req: FastifyRequest, boardId: string): Promise<string> => {
    const sub = requireSub(req);
    assertUuid(boardId, "شناسه‌ی بورد", "BOARD_ID_MALFORMED");
    await requireBoardRole(pool, sub, boardId, "editor", auditActor(req));
    return sub;
  };

  app.get("/boards/:id/versions", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    await editorOf(req, id);
    return { versions: (await listVersions(pool, id)).map(toBoardVersion) };
  });

  app.post("/boards/:id/versions", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const sub = await editorOf(req, id);
    const body = parseBody(createBoardVersionBody, req.body);
    return toBoardVersion(await createUserVersion(pool, snapshots, id, sub, body));
  });

  app.get(
    "/boards/:id/versions/:versionId/snapshot",
    { preHandler: requireAuth },
    async (req, reply) => {
      const { id, versionId } = req.params as { id: string; versionId: string };
      await editorOf(req, id);
      assertUuid(versionId, "شناسه‌ی نسخه");
      const bytes = await readVersion(pool, snapshots, id, versionId);
      return reply
        .header("content-type", "application/octet-stream")
        .header("cache-control", "no-store")
        .send(Buffer.from(bytes));
    },
  );
}
