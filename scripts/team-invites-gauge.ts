/**
 * ★★ سنجه‌ی دعوتِ تیم — M7 گام ۷٫۰.
 *
 * ```bash
 * pnpm teams:invites    # Postgres و MinIO باید بالا باشند (pnpm db:up && pnpm db:migrate)
 * ```
 *
 * ★ api این‌جا با `APP_ENV=staging` بالا می‌آید، نه `local`: تا M7 فاز ۶ دعوت فقط روی ماشینِ توسعه کار می‌کرد و هر تستی که
 *   روی `local` اجرا می‌شد همان را سبز می‌دید.
 */
import { openBoardGauge, type GaugeResponse, type GaugeUser } from "./board-gauge-kit.ts";
import { createReporter } from "./rt-probe-kit.ts";

const { check, finish } = createReporter();
const gauge = await openBoardGauge("silent", { APP_ENV: "staging" });
const { pool, user, team, call } = gauge;

/** شماره‌ای که مالِ هیچ کاربری نیست: پیش‌شماره‌ی `۰۹۰۰` در ایران تخصیص نیافته. */
const phoneOf = (n: number): string => `0900${String(Date.now() % 1_000_00).padStart(5, "0")}${n}0`;
const roleOf = async (teamId: string, who: GaugeUser): Promise<string | null> =>
  (
    await pool.query<{ role: string }>(
      "SELECT role FROM team_members WHERE team_id = $1 AND user_id = $2",
      [teamId, who.id],
    )
  ).rows[0]?.role ?? null;
const codes = (...res: GaugeResponse[]): string => res.map((r) => r.statusCode).join("/");

try {
  const [ownerPhone, guestPhone, otherPhone] = [phoneOf(1), phoneOf(2), phoneOf(3)];
  const owner = await user("صاحب", ownerPhone);
  const guest = await user("مهمان", guestPhone);
  const other = await user("غریبه", otherPhone);
  const teamId = await team(owner.id, false);

  const invite = (who: GaugeUser, body: object) =>
    call("POST", `/teams/${teamId}/invites`, who.auth, body);
  const tokenOf = (res: GaugeResponse) => res.json<{ token?: string }>().token ?? "";
  const accept = (who: GaugeUser, token: string) =>
    call("POST", `/invites/${token || "none"}/accept`, who.auth);

  // ── ۱) لینک به دستِ دعوت‌کننده می‌رسد ─────────────────────────────────
  const made = await invite(owner, { phone: guestPhone, role: "member" });
  const token = tokenOf(made);
  const stored = await pool.query<{ row: string }>(
    "SELECT row_to_json(i)::text AS row FROM team_invites i WHERE team_id = $1",
    [teamId],
  );
  check(
    "★★ بیرون از `local` هم دعوت‌کننده توکن را می‌گیرد، و در دیتابیس فقط هشِ آن هست",
    made.statusCode === 200 && token.length >= 32 && !stored.rows[0]!.row.includes(token),
    `${made.statusCode} · توکن ${token.length} نویسه`,
  );

  // ── ۲) لینک فقط با شماره‌ی دعوت‌شده کار می‌کند ─────────────────────────
  const stolen = await accept(other, token);
  check(
    "★★ لینکی که به دستِ کسِ دیگری برسد او را عضو نمی‌کند و دعوت هم نمی‌سوزد",
    stolen.statusCode === 403 &&
      (await roleOf(teamId, other)) === null &&
      !stolen.rawPayload.toString().includes(guestPhone),
    codes(stolen),
  );
  const welcome = await accept(guest, token);
  const again = await accept(guest, token);
  check(
    "صاحبِ شماره با همان لینک عضو می‌شود، و لینک یک بار مصرف است",
    codes(welcome, again) === "200/404" && (await roleOf(teamId, guest)) === "member",
    `${codes(welcome, again)} · ${await roleOf(teamId, guest)}`,
  );

  // ── ۳) دعوت نقشِ کسی را که عضو است عوض نمی‌کند ─────────────────────────
  const self = await accept(
    owner,
    tokenOf(await invite(owner, { phone: ownerPhone, role: "guest" })),
  );
  const promoted = await accept(
    guest,
    tokenOf(await invite(owner, { phone: guestPhone, role: "admin" })),
  );
  check(
    "★★ دعوتِ دوباره نقشِ عضوِ فعلی را عوض نمی‌کند، نه مالک و نه عضو؛ پاسخ همان نقشِ واقعی است",
    codes(self, promoted) === "200/200" &&
      self.json<{ role: string }>().role === "owner" &&
      promoted.json<{ role: string }>().role === "member" &&
      (await roleOf(teamId, owner)) === "owner" &&
      (await roleOf(teamId, guest)) === "member",
    `مالک ⇒ ${await roleOf(teamId, owner)} · عضو ⇒ ${await roleOf(teamId, guest)}`,
  );

  // ── ۴) تیمِ پُر لینکِ بی‌فایده نمی‌سازد ──────────────────────────────────
  // پلنِ رایگان سه عضو می‌پذیرد؛ یک عضوِ دیگر پُرش می‌کند و بعد برداشته می‌شود.
  const third = await user("سومی");
  await pool.query("INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, 'member')", [
    teamId,
    third.id,
  ]);
  const full = await invite(owner, { phone: otherPhone, role: "member" });
  await pool.query("DELETE FROM team_members WHERE team_id = $1 AND user_id = $2", [
    teamId,
    third.id,
  ]);
  check(
    "تیمِ پُر همان وقتِ دعوت به دعوت‌کننده می‌گوید، نه بعداً به مهمان",
    full.statusCode === 409 && full.rawPayload.toString().includes("QUOTA_EXCEEDED"),
    codes(full),
  );

  // ── ۵) چه کسی دعوت می‌کند، و چه چیزی دعوت نیست ────────────────────────
  const byMember = await invite(guest, { phone: otherPhone, role: "admin" });
  const byStranger = await invite(other, { phone: otherPhone, role: "admin" });
  check(
    "عضوِ ساده و غریبه نمی‌توانند دعوت بسازند",
    codes(byMember, byStranger) === "403/404",
    codes(byMember, byStranger),
  );
  const late = tokenOf(await invite(owner, { phone: otherPhone, role: "member" }));
  await pool.query(
    "UPDATE team_invites SET expires_at = now() - interval '1 second' WHERE team_id = $1 AND accepted_at IS NULL",
    [teamId],
  );
  const expired = await accept(other, late);
  const byEmail = await invite(owner, { email: "gauge@example.com", role: "member" });
  check(
    "دعوتِ منقضی باز نمی‌شود، و دعوتِ ایمیلی لینک نمی‌دهد چون ایمیلِ کسی را نمی‌سنجیم",
    codes(expired, byEmail) === "404/200" &&
      (await roleOf(teamId, other)) === null &&
      tokenOf(byEmail) === "",
    codes(expired, byEmail),
  );
} finally {
  await gauge.close();
}

finish("دعوتِ تیم: لینک به دستِ دعوت‌کننده می‌رسد و فقط برای همان شماره کار می‌کند");
