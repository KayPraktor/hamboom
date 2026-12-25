/**
 * ★★★ سنجه‌ی کامنت، منشن و لینک — M7 فاز ۶، [ADR-074](../ARCHITECTURE_DECISIONS.md#adr-074) و
 * [ADR-078](../ARCHITECTURE_DECISIONS.md#adr-078).
 *
 * ```bash
 * pnpm boards:comments    # Postgres و MinIO باید بالا باشند (pnpm db:up && pnpm db:migrate)
 * ```
 *
 * `buildApp()`ِ واقعی روی دیتابیسِ زنده. اینکه کامنت‌گذار سند را عوض نمی‌کند سنجه‌ی `rt:permission` است، نه این.
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import {
  comment,
  commentThread,
  mention,
  userPublic,
  type Comment,
  type CommentThread,
  type Mention,
  type UserPublic,
} from "../packages/shared-types/src/index.ts";
import { openBoardGauge, type GaugeResponse, type GaugeUser } from "./board-gauge-kit.ts";
import { createReporter } from "./rt-probe-kit.ts";

const SECRET = "متنِ-محرمانه-که-نباید-در-لاگ-بیاید";
const POINT = { kind: "point", x: 10, y: -20.5 } as const;
const ON_ELEMENT = {
  kind: "element",
  elementId: "stk_1",
  relX: 0.5,
  relY: 0.25,
  x: 100,
  y: 200,
} as const;

// ── فرزندِ «لاگ»: همان کار با لاگِ پرحرف؛ خروجی‌اش را چکِ P7 در فرایندِ پدر می‌خوانَد ──
if (process.argv.includes("--log-child")) {
  const g = await openBoardGauge("debug");
  try {
    const owner = await g.user("صاحب");
    const id = await g.board(await g.team(owner.id, true), owner.id, "لاگ");
    const url = `/boards/${id}/threads`;
    const made = await g.call("POST", url, owner.auth, { anchor: POINT, body: SECRET });
    // ردِ قیدِ دیتابیس: Postgres کلِ ردیف را در `detail` می‌گذارد و api خطای ناشناخته را لاگ می‌کند.
    await g.pool.query(
      `ALTER TABLE comments ADD CONSTRAINT gauge_ck CHECK (body <> '${SECRET}!') NOT VALID`,
    );
    const broken = await g.call("POST", url, owner.auth, { anchor: POINT, body: `${SECRET}!` });
    process.stdout.write(`\nنتیجه ${made.statusCode}/${broken.statusCode}\n`);
  } finally {
    await g.pool.query("ALTER TABLE comments DROP CONSTRAINT IF EXISTS gauge_ck");
    await g.close();
  }
  process.exit(0);
}

const { check, finish } = createReporter();
const gauge = await openBoardGauge();
const { pool, user, team, board, member, call } = gauge;

const errorOf = (res: GaugeResponse) =>
  res.json<{ error?: { code: string; message: string } }>().error ?? { code: "", message: "" };
const open = (boardId: string, who: GaugeUser, body: string, anchor: object = POINT) =>
  call("POST", `/boards/${boardId}/threads`, who.auth, { anchor, body });
const reply = (threadId: string, who: GaugeUser, body: string) =>
  call("POST", `/threads/${threadId}/comments`, who.auth, { body });
const threadsOf = async (boardId: string, who: GaugeUser): Promise<CommentThread[]> => {
  const res = await call("GET", `/boards/${boardId}/threads`, who.auth);
  return res.statusCode === 200 ? res.json<{ threads: CommentThread[] }>().threads : [];
};
const mentionsOf = async (who: GaugeUser) => {
  const res = await call("GET", "/me/mentions", who.auth);
  return res.statusCode === 200
    ? res.json<{ items: Mention[]; unread: number }>()
    : { items: [], unread: -1 };
};
const codes = (...res: GaugeResponse[]): string => res.map((r) => r.statusCode).join("/");
const count = async (sql: string, ...params: unknown[]): Promise<number> =>
  (await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${sql}`, params)).rows[0]!.n;

try {
  const owner = await user("صاحب");
  const editor = await user("ویرایشگر");
  const commenter = await user("کامنت‌گذار");
  const viewer = await user("بیننده");
  const outsider = await user("غریبه");
  const suspended = await user("معلق");
  const staff = await user("پشتیبان");
  await pool.query("UPDATE users SET is_staff = true WHERE id = $1", [staff.id]);
  const teamId = await team(owner.id, true);
  const id = await board(teamId, owner.id, "بوردِ سنجه");
  await member(id, editor.id, "editor");
  await member(id, commenter.id, "commenter");
  await member(id, viewer.id, "viewer");
  await member(id, suspended.id, "editor");
  await pool.query("UPDATE users SET status = 'suspended' WHERE id = $1", [suspended.id]);

  // ── ۱) ساختن و خواندن ───────────────────────────────────────────────
  const made = await open(id, commenter, "  سلام ", ON_ELEMENT);
  const first = made.json<CommentThread>();
  check(
    "کامنت‌گذار گفت‌وگو می‌سازد و پاسخ همان قرارداد است",
    made.statusCode === 200 &&
      commentThread.strict().safeParse(first).success &&
      first.comments[0]?.body === "سلام" &&
      first.createdBy.id === commenter.id &&
      JSON.stringify(first.anchor) === JSON.stringify(ON_ELEMENT),
    `${made.statusCode} · ${JSON.stringify(first.anchor)}`,
  );
  const seen = await threadsOf(id, viewer);
  check(
    "بیننده گفت‌وگو را می‌خوانَد، و همان چیزی است که سازنده گرفت",
    JSON.stringify(seen) === JSON.stringify([first]),
    `${seen.length} گفت‌وگو`,
  );
  const denied = [
    await open(id, viewer, "x"),
    await reply(first.id, viewer, "x"),
    await call("POST", `/threads/${first.id}/resolve`, viewer.auth),
    await open(id, staff, "x"),
    await open(id, outsider, "x"),
    await open(id, suspended, "x"),
    await call("GET", `/boards/${id}/threads`, outsider.auth),
    await call("GET", `/boards/${id}/threads`, suspended.auth),
    await call("GET", `/boards/${id}/mentionable`, viewer.auth),
  ];
  const anonymous = [
    await call("GET", `/boards/${id}/threads`, null),
    await call("POST", `/threads/${first.id}/comments`, null, { body: "x" }),
    await call("GET", "/me/mentions", null),
  ];
  check(
    "★★ بیننده، پشتیبان، غریبه و معلق نمی‌نویسند؛ غریبه و معلق نمی‌خوانند؛ بی‌ورود هیچ",
    denied.every((r) => r.statusCode === 403) &&
      anonymous.every((r) => r.statusCode === 401) &&
      (await count(
        "comments c JOIN comment_threads t ON t.id = c.thread_id WHERE t.board_id = $1",
        id,
      )) === 1,
    `${codes(...denied)} · ${codes(...anonymous)}`,
  );
  const real = await reply(first.id, outsider, "x");
  const fake = await reply(randomUUID(), outsider, "x");
  check(
    "شناسه‌ی گفت‌وگو برای غریبه لو نمی‌رود: بوردِ بسته و گفت‌وگوی ناموجود یک جواب دارند",
    codes(real, fake) === "404/404" && errorOf(real).message === errorOf(fake).message,
    `${codes(real, fake)} · ${errorOf(real).message}`,
  );
  const bad = [
    await open(id, editor, " "),
    await open(id, editor, "ا".repeat(4001)),
    await open(id, editor, "a\u0000b"),
    await open(id, editor, "x", { ...ON_ELEMENT, relX: 3 }),
    await reply("نه-شناسه", editor, "x"),
  ];
  const crowd = Array.from({ length: 21 }, () => `<@${randomUUID()}>`).join("");
  const crowded = await open(id, editor, crowd);
  check(
    "ورودیِ خراب ۴۰۰ است، نه ۵۰۰؛ و بیش از ۲۰ منشن هم",
    bad.every((r) => r.statusCode === 400) && errorOf(crowded).message.includes("۲۰"),
    codes(...bad, crowded),
  );

  // ── ۲) پاسخ، ویرایش، حذف ────────────────────────────────────────────
  const second = (await reply(first.id, editor, "پاسخ")).json<Comment>();
  const edited = await call("PATCH", `/comments/${second.id}`, editor.auth, { body: "پاسخِ نو" });
  const foreignEdits = [
    await call("PATCH", `/comments/${second.id}`, commenter.auth, { body: "دستکاری" }),
    await call("PATCH", `/comments/${second.id}`, owner.auth, { body: "دستکاری" }),
    await call("DELETE", `/comments/${second.id}`, commenter.auth),
  ];
  const strangerEdit = await call("PATCH", `/comments/${second.id}`, outsider.auth, { body: "x" });
  const afterEdit = (await threadsOf(id, owner))[0]?.comments[1];
  check(
    "★★ متنِ هر پیام را فقط نویسنده‌اش عوض می‌کند، حتی مالکِ بورد هم نه",
    comment.strict().safeParse(edited.json()).success &&
      foreignEdits.every((r) => r.statusCode === 403) &&
      strangerEdit.statusCode === 404 &&
      afterEdit?.body === "پاسخِ نو" &&
      afterEdit.editedAt !== null,
    `${codes(edited, ...foreignEdits, strangerEdit)} · ${String(afterEdit?.body)}`,
  );
  const byOwner = await call("DELETE", `/comments/${second.id}`, owner.auth);
  const left = await threadsOf(id, owner);
  const lastOne = await call("DELETE", `/comments/${first.comments[0]!.id}`, commenter.auth);
  check(
    "مالکِ بورد هر پیامی را حذف می‌کند، نویسنده مالِ خودش را؛ آخرین پیام گفت‌وگو را هم می‌بَرد",
    codes(byOwner, lastOne) === "204/204" &&
      left[0]?.comments.length === 1 &&
      (await threadsOf(id, owner)).length === 0 &&
      (await count("comments WHERE thread_id = $1", first.id)) === 0,
    codes(byOwner, lastOne),
  );

  // ── ۳) حل‌شده ───────────────────────────────────────────────────────
  const topic = (await open(id, editor, "بحث")).json<CommentThread>();
  const resolved = await call("POST", `/threads/${topic.id}/resolve`, commenter.auth);
  const again = await call("POST", `/threads/${topic.id}/resolve`, owner.auth);
  const late = await reply(topic.id, editor, "دیر");
  const listedResolved = (await threadsOf(id, viewer))[0]?.resolvedAt ?? null;
  const reopened = await call("POST", `/threads/${topic.id}/unresolve`, editor.auth);
  check(
    "حل‌شده: نامِ اولین نفر می‌مانَد، پاسخ ۴۰۹ می‌گیرد، در فهرست می‌مانَد و دوباره باز می‌شود",
    resolved.json<CommentThread>().resolvedBy?.id === commenter.id &&
      again.json<CommentThread>().resolvedBy?.id === commenter.id &&
      late.statusCode === 409 &&
      listedResolved !== null &&
      reopened.json<CommentThread>().resolvedAt === null &&
      (await reply(topic.id, editor, "حالا")).statusCode === 200,
    codes(resolved, again, late, reopened),
  );

  // ── ۴) منشن ─────────────────────────────────────────────────────────
  const at = (who: { id: string }): string => `<@${who.id}>`;
  const listed = await call("GET", `/boards/${id}/mentionable`, commenter.auth);
  const names = listed.json<{ users: UserPublic[] }>().users;
  check(
    "فهرستِ منشن دقیقاً دارندگانِ دسترسی است: نه معلق، نه پشتیبان، نه غریبه",
    names.every((u) => userPublic.strict().safeParse(u).success) &&
      names
        .map((u) => u.id)
        .sort()
        .join() ===
        [owner, editor, commenter, viewer]
          .map((u) => u.id)
          .sort()
          .join(),
    names.map((u) => u.displayName).join("، "),
  );
  const before = await count("comment_threads WHERE board_id = $1", id);
  const refused = [
    await open(id, editor, `سلام ${at(outsider)}`),
    await open(id, editor, `سلام ${at({ id: randomUUID() })}`),
    await open(id, editor, `سلام ${at(suspended)}`),
    await reply(topic.id, editor, `سلام ${at(staff)}`),
  ];
  check(
    "★★ منشنِ کسی که دسترسی ندارد رد می‌شود، با همان جوابِ کسی که اصلاً وجود ندارد؛ و چیزی نوشته نمی‌شود",
    refused.every((r) => r.statusCode === 400) &&
      new Set(refused.map((r) => errorOf(r).message)).size === 1 &&
      (await count("comment_threads WHERE board_id = $1", id)) === before,
    `${codes(...refused)} · ${errorOf(refused[0]!).message}`,
  );
  const tagged = await reply(
    topic.id,
    editor,
    `${at(viewer)} و ${at(viewer)} و ${at(editor).toUpperCase()} ببینید`,
  );
  const note = tagged.json<Comment>();
  const viewerBox = await mentionsOf(viewer);
  const selfBox = await mentionsOf(editor);
  check(
    "منشن به فهرستِ همان نفر می‌رسد، یک بار؛ منشنِ خود خبر نمی‌سازد",
    note.mentions
      .map((m) => m.id)
      .sort()
      .join() === [viewer.id, editor.id].sort().join() &&
      viewerBox.unread === 1 &&
      viewerBox.items.length === 1 &&
      mention.strict().safeParse(viewerBox.items[0]).success &&
      viewerBox.items[0]?.boardTitle === "بوردِ سنجه" &&
      viewerBox.items[0]?.author.id === editor.id &&
      selfBox.unread === 0,
    `بیننده ${viewerBox.unread} · خودش ${selfBox.unread}`,
  );
  const wrongReader = await call("POST", "/me/mentions/read", commenter.auth, {
    threadId: topic.id,
  });
  const stillUnread = (await mentionsOf(viewer)).unread;
  await call("POST", "/me/mentions/read", viewer.auth, { threadId: topic.id });
  const readBox = await mentionsOf(viewer);
  await call("PATCH", `/comments/${note.id}`, editor.auth, {
    body: `${at(viewer)} و ${at(commenter)}`,
  });
  const keptRead = await mentionsOf(viewer);
  const added = await mentionsOf(commenter);
  await call("PATCH", `/comments/${note.id}`, editor.auth, { body: "هیچ‌کس" });
  const gone = await mentionsOf(commenter);
  check(
    "«خوانده شد» فقط مالِ خودم؛ ویرایش منشنِ نو را خبر می‌دهد، مانده را دوباره نه، و برداشته را پاک می‌کند",
    wrongReader.statusCode === 204 &&
      stillUnread === 1 &&
      readBox.unread === 0 &&
      readBox.items[0]?.readAt !== null &&
      keptRead.unread === 0 &&
      keptRead.items.length === 1 &&
      added.unread === 1 &&
      gone.items.length === 0,
    `${stillUnread} ⇒ ${readBox.unread} · مانده ${keptRead.unread} · نو ${added.unread} · برداشته ${gone.items.length}`,
  );

  // ── ۵) دسترسی که برداشته شود، متن هم می‌رود ─────────────────────────
  await reply(topic.id, owner, `${at(commenter)} ${SECRET}`);
  const had = await mentionsOf(commenter);
  await pool.query("DELETE FROM board_members WHERE board_id = $1 AND user_id = $2", [
    id,
    commenter.id,
  ]);
  const lost = await mentionsOf(commenter);
  await pool.query("UPDATE users SET is_staff = true WHERE id = $1", [commenter.id]);
  const lostStaff = await mentionsOf(commenter);
  await pool.query("UPDATE users SET is_staff = false WHERE id = $1", [commenter.id]);
  await member(id, commenter.id, "commenter");
  await pool.query("UPDATE boards SET deleted_at = now() WHERE id = $1", [id]);
  const trashed = await mentionsOf(commenter);
  const trashedThreads = await call("GET", `/boards/${id}/threads`, owner.auth);
  await pool.query("UPDATE boards SET deleted_at = NULL WHERE id = $1", [id]);
  check(
    "★★ کسی که از بورد بیرون می‌رود متنِ منشن‌هایش را هم دیگر نمی‌بیند، حتی اگر پشتیبان باشد؛ بوردِ سطل هم همین‌طور",
    had.unread === 1 &&
      lost.items.length === 0 &&
      lost.unread === 0 &&
      lostStaff.items.length === 0 &&
      trashed.items.length === 0 &&
      trashedThreads.statusCode === 404,
    `داشت ${had.items.length} · بی‌دسترسی ${lost.items.length} · پشتیبان ${lostStaff.items.length} · سطل ${trashed.items.length}`,
  );

  // ── ۶) لینکِ «کامنت بگذارد» ─────────────────────────────────────────
  const share = await call("PUT", `/boards/${id}/access`, owner.auth, {
    accessMode: "link_comment",
  });
  const { linkToken } = share.json<{ linkToken?: string }>();
  const joined = await call("POST", "/public/boards/resolve", outsider.auth, { linkToken });
  const guest = [
    await open(id, outsider, "مهمان"),
    await call("GET", `/boards/${id}/mentionable`, outsider.auth),
  ];
  const guestLimits = [
    await call("PATCH", `/boards/${id}`, outsider.auth, { title: "دستکاری" }),
    await call("GET", `/boards/${id}/versions`, outsider.auth),
    await call("PUT", `/boards/${id}/access`, outsider.auth, { accessMode: "team" }),
  ];
  const guestToken = await call("GET", `/boards/${id}/rt-token`, outsider.auth);
  const claims = JSON.parse(
    Buffer.from(guestToken.json<{ token: string }>().token.split(".")[1]!, "base64url").toString(),
  ) as { role: string };
  const other = await user("مهمانِ دوم");
  await call("POST", "/public/boards/resolve", other.auth, { linkToken });
  const seenBy = async (who: GaugeUser): Promise<string[]> =>
    (await call("GET", `/boards/${id}/mentionable`, who.auth))
      .json<{ users: UserPublic[] }>()
      .users.map((u) => u.id);
  const hidden = await seenBy(outsider);
  const hiddenMention = await open(id, outsider, at(other));
  const ownerSees = await seenBy(owner);
  await open(id, other, "من هم هستم");
  const shown = await seenBy(outsider);
  check(
    "★★ لینکِ عمومی فهرستِ نامِ بازکننده‌هایش را نمی‌دهد: مهمان فقط اعضا و کسانی را می‌بیند که پیامی گذاشته‌اند",
    !hidden.includes(other.id) &&
      hidden.includes(owner.id) &&
      hiddenMention.statusCode === 400 &&
      errorOf(hiddenMention).message === errorOf(refused[0]!).message &&
      ownerSees.includes(other.id) &&
      shown.includes(other.id),
    `مهمان ${hidden.length} ⇒ ${shown.length} · مالک ${ownerSees.length}`,
  );
  await call("PUT", `/boards/${id}/access`, owner.auth, { accessMode: "private" });
  const cut = await call("GET", `/boards/${id}/threads`, outsider.auth);
  check(
    "★★ مهمانِ لینک کامنت می‌گذارد ولی نه عنوان، نه تاریخچه، نه اشتراک؛ لینک که بسته شود هیچ",
    joined.json<{ role: string }>().role === "commenter" &&
      claims.role === "commenter" &&
      guest.every((r) => r.statusCode === 200) &&
      guestLimits.every((r) => r.statusCode === 403) &&
      cut.statusCode === 403,
    `${codes(joined, ...guest)} · ${codes(...guestLimits)} · توکن ${claims.role} · بعد ${cut.statusCode}`,
  );

  // ── ۷) هم‌زمانی: حذفِ آخرین پیام در برابرِ پاسخ، با هم‌پوشانیِ اجباری ──
  let orphans = 0;
  let strange = "";
  let overlapped = 0;
  for (const order of ["reply-first", "delete-first"] as const) {
    const race = (await open(id, editor, "مسابقه")).json<CommentThread>();
    const gate = await pool.connect();
    await gate.query("BEGIN");
    await gate.query("SELECT 1 FROM comment_threads WHERE id = $1 FOR UPDATE", [race.id]);
    const acts = {
      reply: () => reply(race.id, owner, "پاسخِ هم‌زمان"),
      remove: () => call("DELETE", `/comments/${race.comments[0]!.id}`, editor.auth),
    };
    const waiting = async (n: number): Promise<boolean> => {
      for (let i = 0; i < 100; i++) {
        const blocked = await count(
          "pg_stat_activity WHERE wait_event_type = 'Lock' AND query ILIKE '%comment_threads%'",
        );
        if (blocked >= n) return true;
        await new Promise((r) => setTimeout(r, 20));
      }
      return false;
    };
    const one = order === "reply-first" ? acts.reply() : acts.remove();
    const okOne = await waiting(1);
    const two = order === "reply-first" ? acts.remove() : acts.reply();
    if (okOne && (await waiting(2))) overlapped++;
    await gate.query("COMMIT");
    gate.release();
    const [a, b] = await Promise.all([one, two]);
    const expected = order === "reply-first" ? "200/204" : "204/404";
    if (codes(a, b) !== expected) strange += `${order}=${codes(a, b)} `;
    orphans += await count(
      "comment_threads t WHERE t.id = $1 AND NOT EXISTS (SELECT 1 FROM comments c WHERE c.thread_id = t.id)",
      race.id,
    );
  }
  check(
    "★★ حذفِ آخرین پیام و پاسخِ هم‌زمان: نه گفت‌وگوی تهی، نه ۵۰۰",
    overlapped === 2 && orphans === 0 && strange === "",
    `هم‌پوشانی ${overlapped} از ۲ · تهی ${orphans} · ${strange || "طبقِ انتظار"}`,
  );

  // ── ۸) سقف‌ها و کپی ─────────────────────────────────────────────────
  const busy = await board(teamId, owner.id, "شلوغ");
  const long = (await open(busy, owner, "۰")).json<CommentThread>();
  await pool.query(
    `INSERT INTO comments (id, thread_id, author_id, body)
     SELECT gen_random_uuid(), $1, $2, repeat('پر ', 30) FROM generate_series(1, 4000)`,
    [long.id, owner.id],
  );
  await pool.query(
    `INSERT INTO comment_threads (id, board_id, anchor_kind, anchor_x, anchor_y, created_by)
     SELECT gen_random_uuid(), $1, 'point', n, n, $2 FROM generate_series(1, 999) n`,
    [busy, owner.id],
  );
  await pool.query(
    `INSERT INTO comments (id, thread_id, author_id, body)
     SELECT gen_random_uuid(), t.id, $2, 'پر' FROM comment_threads t WHERE t.board_id = $1 AND t.id <> $3`,
    [busy, owner.id, long.id],
  );
  const overComments = await reply(long.id, owner, "یکی بیشتر");
  const overThreads = await open(busy, owner, "یکی بیشتر");
  const t0 = performance.now();
  const full = await threadsOf(busy, owner);
  const took = performance.now() - t0;
  check(
    "سقفِ ۵۰۰۰ پیام ۴۰۹ می‌دهد، و بوردِ پُر زیرِ یک ثانیه خوانده می‌شود",
    codes(overComments, overThreads) === "409/409" && full.length === 1000 && took < 1000,
    `${codes(overComments, overThreads)} · ${full.length} گفت‌وگو در ${took.toFixed(0)}ms`,
  );
  const copy = await call("POST", `/boards/${id}/duplicate`, owner.auth);
  const copied = await threadsOf(copy.json<{ id: string }>().id, owner);
  check(
    "تکثیرِ بورد گفت‌وگوها را نمی‌بَرد",
    copy.statusCode === 200 && copied.length === 0 && (await threadsOf(id, owner)).length > 0,
    `${copy.statusCode} · ${copied.length}`,
  );

  // ── ۹) P7 ───────────────────────────────────────────────────────────
  const child = spawnSync(
    process.execPath,
    ["--env-file-if-exists=.env", fileURLToPath(import.meta.url), "--log-child"],
    { encoding: "utf8" },
  );
  const log = child.stdout + child.stderr;
  check(
    "★★ متنِ کامنت در لاگ نمی‌آید، نه در درخواستِ سالم و نه وقتی دیتابیس همان ردیف را رد می‌کند",
    log.includes("نتیجه 200/500") &&
      log.includes("/threads") &&
      log.includes("gauge_ck") &&
      !log.includes(SECRET),
    `${/نتیجه \S+/.exec(log)?.[0] ?? "بی‌نتیجه"} · ${log.length} نویسه لاگ`,
  );
} finally {
  await gauge.close();
}

finish("کامنت و منشن: هر کس فقط همان‌قدر که دسترسی دارد");
