import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

import { databaseEnvSchema, loadEnv } from "@hamboom/config";
import { createLogger, createPostgresUpdateLog } from "@hamboom/realtime";
import pg from "pg";

import { addMember, cleanupSeed, seedBoard, type SeededBoard } from "./rt-seed.ts";

/**
 * ★★★ سنجه‌ی ذخیره‌ی دسته‌ای روی Postgresِ **واقعی** — M7 ۷٫۵، [ADR-079](../ARCHITECTURE_DECISIONS.md#adr-079).
 *
 * تستِ واحدش استخرِ ساختگی دارد و درباره‌ی شکلِ دسته‌هاست. اینجا چیزهایی سنجیده می‌شود که فقط خودِ
 * دیتابیس می‌تواند بگوید: چند تراکنش واقعاً زده شد (`xmin`)، هر ردیف payload و کاربرِ خودش را دارد،
 * کلیدِ خارجیِ واقعی فقط کارِ همان یک نفر را رد می‌کند، و شماره‌ها از مرزِ snapshot عقب نمی‌روند.
 *
 *   pnpm rt:batch
 */

const MANY = 1000;
let failed = 0;
function check(name: string, ok: boolean, detail: string): void {
  if (!ok) failed++;
  process.stdout.write(`${ok ? "✔" : "✖"} ${name} — ${detail}\n`);
}

const env = loadEnv(databaseEnvSchema);
const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  ssl: env.DATABASE_SSL ? { rejectUnauthorized: false } : undefined,
  max: 5,
});
const log = createPostgresUpdateLog({ pool, logger: createLogger({ level: "fatal" }) });
const seed = await seedBoard(pool);
const boardId = seed.boardId;
const userId = await addMember(pool, boardId, "editor");
/** بوردهای دیگری که وسطِ کار ساخته می‌شوند — برای پاک‌سازیِ آخر. */
const extra: SeededBoard[] = [];
/** عددِ `i` در چهار بایت — تا هر ردیف خودش بگوید مالِ کدام صداکردن است. */
const payload = (i: number): Uint8Array => new Uint8Array(new Uint32Array([i]).buffer);
const numberOf = (b: Buffer): number => new Uint32Array(new Uint8Array(b).buffer)[0]!;

try {
  // ── ۱) هزار نوشتنِ هم‌زمان: همه می‌نشینند، هر کدام با شماره‌ی خودش، در چند تراکنش ──
  const startedAt = performance.now();
  const results = await Promise.all(
    Array.from({ length: MANY }, (_, i) =>
      log.append(boardId, payload(i), i % 3 === 0 ? null : userId),
    ),
  );
  const elapsed = performance.now() - startedAt;
  const rows = (
    await pool.query<{
      seq: string;
      payload: Buffer;
      size: number;
      who: string | null;
      tx: string;
    }>(
      `SELECT seq, payload, byte_size AS size, origin_user_id AS who, xmin::text AS tx
         FROM board_updates WHERE board_id = $1 ORDER BY seq`,
      [boardId],
    )
  ).rows;
  const wrong = results.filter((r, i) => {
    const row = rows[r.seq - 1];
    return (
      row === undefined ||
      Number(row.seq) !== r.seq ||
      numberOf(row.payload) !== i ||
      row.size !== 4 ||
      row.who !== (i % 3 === 0 ? null : userId)
    );
  }).length;
  check(
    "هر نوشتن شماره، محتوا و کاربرِ خودش را دارد",
    rows.length === MANY && wrong === 0,
    `${String(rows.length)} ردیف، ${String(wrong)} ناجور`,
  );
  check(
    "ترتیبِ شماره‌ها همان ترتیبِ رسیدن است",
    results.every((r, i) => r.seq === i + 1),
    `از ${String(results[0]?.seq)} تا ${String(results.at(-1)?.seq)}`,
  );
  const transactions = new Set(rows.map((r) => r.tx)).size;
  check(
    "نوشتن‌های منتظر با هم رفتند، نه یکی‌یکی",
    transactions <= 10,
    `${String(MANY)} تغییر در ${String(transactions)} تراکنش، ${elapsed.toFixed(0)}ms`,
  );

  // ── ۲) کاربری که وسطِ کار از دیتابیس رفته: فقط نوشتنِ خودش رد می‌شود ──
  const gone = randomUUID();
  const mixed = await Promise.allSettled(
    Array.from({ length: 21 }, (_, i) =>
      log.append(boardId, payload(5000 + i), i === 10 ? gone : userId),
    ),
  );
  const refused = mixed.flatMap((r, i) => (r.status === "rejected" ? [i] : []));
  const { rows: kept } = await pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM board_updates WHERE board_id = $1 AND seq > $2",
    [boardId, MANY],
  );
  check(
    "ردیفِ خرابِ یک نفر کارِ بیست نفرِ دیگر را نمی‌بَرد",
    refused.join() === "10" && kept[0]?.n === 20,
    `ردشده: ${refused.join() || "هیچ"}، نشسته: ${String(kept[0]?.n)}`,
  );

  // ── ۳) بعد از فشرده‌سازی (ردیف‌ها رفته‌اند) شماره از snapshot ادامه پیدا می‌کند ──
  const top = await log.latestSeq(boardId);
  await pool.query(
    `INSERT INTO board_snapshots (id, board_id, seq_upto, storage_key, state_vector, byte_size, element_count)
     VALUES ($1, $2, $3, $4, ''::bytea, 1, 0)`,
    [randomUUID(), boardId, top, `rt-batch/${boardId}`],
  );
  await log.prune(boardId, top);
  const after = await Promise.all(
    Array.from({ length: 5 }, (_, i) => log.append(boardId, payload(i), userId)),
  );
  check(
    "بعد از فشرده‌سازی شماره‌ها عقب نمی‌روند",
    after.map((r) => r.seq).join() === [1, 2, 3, 4, 5].map((i) => top + i).join(),
    `مرز ${String(top)}، بعدی‌ها ${after.map((r) => r.seq).join("،")}`,
  );

  // ── ۴) دو فرایندِ هم‌زمان روی یک بورد: برخورد یا دوباره نوشته می‌شود یا **گفته** می‌شود ──
  const other = createPostgresUpdateLog({ pool, logger: createLogger({ level: "fatal" }) });
  const before = await log.latestSeq(boardId);
  const racing = await Promise.allSettled(
    Array.from({ length: 200 }, (_, i) =>
      (i % 2 === 0 ? log : other).append(boardId, payload(i), userId),
    ),
  );
  const said = racing.filter((r) => r.status === "fulfilled").length;
  const { rows: landed } = await pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM board_updates WHERE board_id = $1 AND seq > $2",
    [boardId, before],
  );
  check(
    "با دو نویسنده‌ی هم‌زمان هیچ «ذخیره شد»ی دروغ نیست",
    said === landed[0]?.n && said > 0,
    `${String(said)} تا گفتند ذخیره شد، ${String(landed[0]?.n)} ردیف هست`,
  );

  // ── ۵) زمانِ آخرین کار روی بورد: ترتیبِ صفحه‌ی اول از همین ستون است ──
  const active = await seedBoard(pool);
  extra.push(active);
  const activeUser = await addMember(pool, active.boardId, "editor");
  const LONG_AGO = "2026-01-01T00:00:00Z";
  await pool.query("UPDATE boards SET last_activity_at = $2 WHERE id = $1", [
    active.boardId,
    LONG_AGO,
  ]);
  const activityAt = async (): Promise<number> =>
    (
      await pool.query<{ at: Date }>("SELECT last_activity_at AS at FROM boards WHERE id = $1", [
        active.boardId,
      ])
    ).rows[0]!.at.getTime();

  await log.append(active.boardId, payload(1), null);
  await sleep(200);
  check(
    "نوشتنِ جبرانیِ سرور «کار» حساب نمی‌شود",
    (await activityAt()) === Date.parse(LONG_AGO),
    new Date(await activityAt()).toISOString(),
  );

  // ⚠️ همان لحظه یک نفر دارد نامِ بورد را عوض می‌کند و ردیفش قفل است: زمان منتظر می‌مانَد، ذخیره نه.
  const renaming = await pool.connect();
  let waitedMs = Number.POSITIVE_INFINITY;
  let saved: { at: number } | undefined;
  try {
    await renaming.query("BEGIN");
    await renaming.query("UPDATE boards SET title = 'نامِ تازه' WHERE id = $1", [active.boardId]);
    const from = performance.now();
    saved = await Promise.race([
      log.append(active.boardId, payload(2), activeUser),
      sleep(3000).then(() => undefined),
    ]);
    if (saved) waitedMs = performance.now() - from;
    check(
      "ردیفِ قفل‌شده‌ی بورد «ذخیره شد» را نگه نمی‌دارد",
      saved !== undefined && (await activityAt()) === Date.parse(LONG_AGO),
      saved ? `${waitedMs.toFixed(0)}ms، در حالی که قفل هنوز باز نشده بود` : "بیش از ۳ ثانیه",
    );
  } finally {
    await renaming.query("COMMIT");
    renaming.release();
  }

  const until = performance.now() + 3000;
  while ((await activityAt()) === Date.parse(LONG_AGO) && performance.now() < until) {
    await sleep(20);
  }
  const moved = await activityAt();
  check(
    "تغییرِ کاربر زمانِ آخرین کار را به همان لحظه می‌بَرد",
    saved !== undefined && Math.abs(moved - saved.at) < 3000,
    `ذخیره ${saved ? new Date(saved.at).toISOString() : "نشد"}، بورد ${new Date(moved).toISOString()}`,
  );
} catch (cause) {
  // ⚠️ سنجه گزارش می‌دهد، crash نمی‌کند: شکستِ خودش باید از شکستِ چیزی که می‌سنجد جدا دیده شود.
  check("سنجه تا آخر رفت", false, String(cause));
} finally {
  for (const one of [seed, ...extra]) await cleanupSeed(pool, one);
  await pool.end();
}
process.stdout.write(
  failed === 0 ? "✔ ذخیره‌ی دسته‌ای سالم است\n" : `✖ ${String(failed)} چک افتاد\n`,
);
process.exit(failed === 0 ? 0 : 1);
