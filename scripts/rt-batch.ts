import { randomUUID } from "node:crypto";

import { databaseEnvSchema, loadEnv } from "@hamboom/config";
import { createLogger, createPostgresUpdateLog } from "@hamboom/realtime";
import pg from "pg";

import { addMember, cleanupSeed, seedBoard } from "./rt-seed.ts";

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
} catch (cause) {
  // ⚠️ سنجه گزارش می‌دهد، crash نمی‌کند: شکستِ خودش باید از شکستِ چیزی که می‌سنجد جدا دیده شود.
  check("سنجه تا آخر رفت", false, String(cause));
} finally {
  await cleanupSeed(pool, seed);
  await pool.end();
}
process.stdout.write(
  failed === 0 ? "✔ ذخیره‌ی دسته‌ای سالم است\n" : `✖ ${String(failed)} چک افتاد\n`,
);
process.exit(failed === 0 ? 0 : 1);
