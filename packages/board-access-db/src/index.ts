import type { BoardAccessInput, BoardAccessReader } from "@hamboom/auth-core";
import type { BoardAccessMode, BoardRole, TeamRole } from "@hamboom/shared-types";
import type pg from "pg";

/**
 * `packages/board-access-db` — پیاده‌سازیِ pgِ پورتِ `BoardAccessReader` (auth-core)، **منبعِ واحد** برای
 * `apps/api` و `apps/realtime` (M3 فاز ۷، [ADR-046](../../../ARCHITECTURE_DECISIONS.md#adr-046)).
 *
 * ★ **چرا مشترک، نه کپی در هر اپ:** این کوئری داده‌ای می‌دهد که `effectiveBoardRole` روی آن **تصمیمِ
 * دسترسی** می‌گیرد. اگر api و realtime دو نسخه‌ی واگرا داشتند، یکی می‌گفت viewer و دیگری editor — همان
 * ناسازگاریِ امنیتی که ADR-012 از آن می‌ترسد. یک تعریف، دو مصرف‌کننده — دریفت غیرممکن.
 *
 * ⚠️ **DP-4:** `hasValidLink` از `board_link_grants` می‌آید — گرنتی که مهمانِ لینک هنگامِ `resolve` گرفت،
 * **فقط اگر** `link_token_hash`ش با توکنِ **فعلیِ** بورد بخواند (ابطالِ خودکار). `null` = بورد وجود ندارد.
 *
 * ★ **M6 ([ADR-066](../../../ARCHITECTURE_DECISIONS.md#adr-066) §۴):** `u.status` هم خوانده می‌شود ⇒ `isSuspended`.
 * چون همین یک reader را api **و** realtime می‌سازند، تعلیق با یک تغییر در هر دو fail-closed شد — دقیقاً همان
 * دلیلی که این پکیج مشترک است. کاربرِ ناموجود (`u.*` NULL) `isSuspended=false` می‌گیرد و با بقیه‌ی منابعِ
 * خالی به `null` می‌رسد (fail-closed از راهِ `effectiveBoardRole`).
 */

/** هرچیزی که `.query` دارد — `Pool` یا `PoolClient` (تراکنش)؛ اپ نمونه‌اش را تزریق می‌کند. */
export type Queryable = Pick<pg.Pool, "query"> | Pick<pg.PoolClient, "query">;

export function createPgBoardAccessReader(db: Queryable): BoardAccessReader {
  return {
    async read(sub, boardId) {
      // نه با `.get(boardId)`: Postgres شناسه را با حروفِ کوچک برمی‌گرداند و ورودی شاید بزرگ باشد.
      const [input] = (await readBoardAccesses(db, sub, [boardId])).values();
      return input ?? null;
    },
  };
}

interface AccessRow {
  board_id: string;
  access_mode: BoardAccessMode;
  is_board_owner: boolean;
  is_staff: boolean | null;
  user_status: string | null;
  direct_role: BoardRole | null;
  team_role: TeamRole | null;
  has_valid_link: boolean;
}

/** منابعِ دسترسیِ یک نفر روی یک بورد. `who` عبارتِ SQLِ شناسه‌ی همان نفر است، نه ورودیِ کاربر. */
const accessColumns = (who: string): string => `
         b.id AS board_id,
         b.access_mode,
         (b.created_by = ${who}) AS is_board_owner,
         u.is_staff,
         u.status AS user_status,
         bm.role AS direct_role,
         tm.role AS team_role,
         (lg.link_token_hash IS NOT NULL
          AND b.link_token_hash IS NOT NULL
          AND lg.link_token_hash = b.link_token_hash) AS has_valid_link`;

const accessJoins = (who: string): string => `
    LEFT JOIN board_members bm     ON bm.board_id = b.id      AND bm.user_id = ${who}
    LEFT JOIN team_members tm      ON tm.team_id  = b.team_id AND tm.user_id = ${who}
    LEFT JOIN board_link_grants lg ON lg.board_id = b.id      AND lg.user_id = ${who}`;

const toAccessInput = (r: AccessRow): BoardAccessInput => ({
  isStaff: r.is_staff ?? false,
  isSuspended: r.user_status === "suspended",
  isBoardOwner: r.is_board_owner,
  accessMode: r.access_mode,
  directRole: r.direct_role ?? null,
  teamRole: r.team_role ?? null,
  hasValidLink: r.has_valid_link,
});

/** همان `read`، برای چند بورد در یک کوئری. بوردی که نیست (یا حذف شده) در خروجی نمی‌آید. */
export async function readBoardAccesses(
  db: Queryable,
  sub: string,
  boardIds: readonly string[],
): Promise<Map<string, BoardAccessInput>> {
  const { rows } = await db.query<AccessRow>(
    `SELECT ${accessColumns("$1")}
       FROM boards b
       LEFT JOIN users u ON u.id = $1
       ${accessJoins("$1")}
      WHERE b.id = ANY($2::uuid[]) AND b.deleted_at IS NULL`,
    [sub, boardIds],
  );
  return new Map(rows.map((r) => [r.board_id, toAccessInput(r)]));
}

export interface BoardAudienceMember {
  id: string;
  display_name: string;
  presence_color: string;
  access: BoardAccessInput;
}

/**
 * هر کسی که **شاید** به این بورد راه داشته باشد: سازنده، عضوِ مستقیم، عضوِ تیم، و مهمانِ لینک.
 *
 * ⚠️ فهرستِ نامزدهاست، نه فهرستِ دارندگانِ دسترسی: تصمیم همچنان با `effectiveBoardRole` روی `access` است (مهمانِ لینکِ باطل‌شده هم
 * این‌جا هست). staffِ بی‌عضویت نامزد نیست.
 */
export async function listBoardAudience(
  db: Queryable,
  boardId: string,
): Promise<BoardAudienceMember[]> {
  const { rows } = await db.query<
    AccessRow & { id: string; display_name: string; presence_color: string }
  >(
    `SELECT u.id, u.display_name, u.presence_color, ${accessColumns("u.id")}
       FROM boards b
       JOIN users u ON u.deleted_at IS NULL AND u.id IN (
              SELECT b.created_by
              UNION SELECT user_id FROM board_members     WHERE board_id = b.id
              UNION SELECT user_id FROM team_members      WHERE team_id  = b.team_id
              UNION SELECT user_id FROM board_link_grants WHERE board_id = b.id)
       ${accessJoins("u.id")}
      WHERE b.id = $1 AND b.deleted_at IS NULL
      ORDER BY u.display_name, u.id`,
    [boardId],
  );
  return rows.map((r) => ({
    id: r.id,
    display_name: r.display_name,
    presence_color: r.presence_color,
    access: toAccessInput(r),
  }));
}
