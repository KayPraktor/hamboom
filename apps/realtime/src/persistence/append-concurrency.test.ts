import type pg from "pg";
import { describe, expect, it } from "vitest";

import { createLogger } from "../log.ts";
import { createPostgresUpdateLog } from "./postgres-update-log.ts";

/**
 * ★★ نگهبانِ باگی که سنجه‌ی ۵۰۰ updateِ گام ۴٫۴ پیدا کرد.
 *
 * **۴۳ تا از ۵۰۰** append گم می‌شدند. علتش `READ COMMITTED` است: دو تراکنشِ
 * همزمان ردیفِ commitنشده‌ی هم را **نمی‌بینند**، پس هر دو یک `seq` می‌گیرند؛
 * یکی می‌نشیند و آن یکی به ایندکسِ یکتا می‌خورد. پنج تلاش تمام می‌شود و
 * update **از بین می‌رود** — بی‌صدا، چون کلاینت فقط `unsaved` می‌بیند.
 *
 * ⚠️ **تستِ گام ۴٫۳ هیچ‌وقت این را نمی‌دید: آنجا یک update بود.** همزمانی فقط
 * زیرِ بار دیده می‌شود.
 *
 * ── چرا استخرِ ساختگی، و نه Postgresِ واقعی ────────────────────────────
 *
 * ادعای این تست درباره‌ی **سریالی‌بودنِ تخصیص** است، نه درباره‌ی Postgres. پس
 * استخرِ ساختگی دقیقاً همان چیزی را بازمی‌سازد که باگ را می‌ساخت — «`MAX` را در
 * لحظه‌ی شروع بخوان، بعد از یک وقفه بنویس» — و اگر صف برداشته شود **قرمز
 * می‌شود**. ادعای دوامِ واقعی جای دیگری است
 * ([`scripts/rt-compaction.ts`](../../../../scripts/rt-compaction.ts)).
 */

const UNIQUE_VIOLATION = "23505";

/** یک ردیفِ `INSERT`، به همان ترتیبی که در پارامترها آمده. */
interface SentRow {
  payload: Buffer;
  user: string | null;
}

/** ردیف‌های یک `INSERT`: پارامترِ اول بورد است و بعدش سه‌تا‌سه‌تا payload، اندازه، کاربر. */
function sentRows(params: unknown[]): SentRow[] {
  const rows: SentRow[] = [];
  for (let i = 1; i < params.length; i += 3) {
    rows.push({ payload: params[i] as Buffer, user: params[i + 2] as string | null });
  }
  return rows;
}

/** استخری که رفتارِ `READ COMMITTED` را بازی می‌کند. `inserts` هر دستورِ رسیده را نگه می‌دارد. */
function racyPool(inserts: SentRow[][] = []): pg.Pool {
  const committed = new Map<string, Set<number>>();

  return {
    async query(text: string, params: unknown[]) {
      const boardId = params[0] as string;
      const sent = sentRows(params);
      inserts.push(sent);
      const rows = committed.get(boardId) ?? new Set<number>();
      committed.set(boardId, rows);

      if (!text.includes("INSERT INTO board_updates")) {
        throw new Error(`این استخرِ ساختگی فقط INSERT را می‌فهمد: ${text.slice(0, 40)}`);
      }

      // ★ `MAX` **قبل** از وقفه خوانده می‌شود: همان پنجره‌ای که دو تراکنشِ
      //   همزمان در آن یک عدد می‌گیرند.
      const first = Math.max(0, ...rows) + 1;
      const seqs = sent.map((_, i) => first + i);
      await new Promise((tick) => setTimeout(tick, 1));

      if (seqs.some((seq) => rows.has(seq))) {
        const error = new Error("duplicate key value violates unique constraint") as Error & {
          code: string;
        };
        error.code = UNIQUE_VIOLATION;
        throw error;
      }
      for (const seq of seqs) rows.add(seq);
      return {
        rows: seqs.map((seq) => ({ seq: String(seq), created_at: new Date(0) })),
        rowCount: seqs.length,
      };
    },
  } as unknown as pg.Pool;
}

describe("★★ تخصیصِ seq زیرِ بار", () => {
  it("۲۰۰ appendِ همزمان روی یک بورد **هیچ‌کدام** گم نمی‌شوند", async () => {
    const log = createPostgresUpdateLog({
      pool: racyPool(),
      logger: createLogger({ level: "fatal" }),
    });

    const results = await Promise.all(
      Array.from({ length: 200 }, () => log.append("brd_hot", new Uint8Array([1]), null)),
    );

    const seqs = results.map((r) => r.seq).sort((a, b) => a - b);
    expect(new Set(seqs).size).toBe(200);
    expect(seqs[0]).toBe(1);
    expect(seqs.at(-1)).toBe(200);
  });

  it("★ و بوردهای مختلف همچنان **موازی** می‌مانند — صف به‌ازای بورد است", async () => {
    const log = createPostgresUpdateLog({
      pool: racyPool(),
      logger: createLogger({ level: "fatal" }),
    });

    // ⚠️ اگر صف سراسری بود، این ۱۰۰ نوشتن روی ۱۰۰ بوردِ **جدا** هم پشتِ سر هم
    //    می‌رفتند و کلِ سرور را به سرعتِ یک بورد محدود می‌کرد.
    const started = Date.now();
    await Promise.all(
      Array.from({ length: 100 }, (_, i) =>
        log.append(`brd_${String(i)}`, new Uint8Array([1]), null),
      ),
    );

    // هر نوشتن ۱ms وقفه دارد؛ سریالی یعنی ≥۱۰۰ms.
    expect(Date.now() - started).toBeLessThan(80);
  });

  it("ترتیبِ `seq` همان ترتیبِ صداکردن است", async () => {
    const log = createPostgresUpdateLog({
      pool: racyPool(),
      logger: createLogger({ level: "fatal" }),
    });

    // ★ این فقط زیبایی نیست: `since` با `ORDER BY seq` می‌خواند، پس ترتیبِ
    //   `seq` همان ترتیبی است که بارگذاری updateها را اعمال می‌کند.
    const order: number[] = [];
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        log.append("brd_order", new Uint8Array([i]), null).then((r) => {
          order.push(r.seq);
        }),
      ),
    );

    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("شکستِ یک نوشتن، صفِ همان بورد را نمی‌خواباند", async () => {
    let calls = 0;
    const pool = {
      query: () => {
        calls++;
        if (calls === 1) return Promise.reject(new Error("دیتابیس رفت"));
        return Promise.resolve({
          rows: [{ seq: String(calls), created_at: new Date(0) }],
          rowCount: 1,
        });
      },
    } as unknown as pg.Pool;
    const log = createPostgresUpdateLog({ pool, logger: createLogger({ level: "fatal" }) });

    // ⚠️ اگر صف با `then(task)`ِ تنها ساخته شود، اولین شکست همه‌ی نوبت‌های بعدی
    //    را برای همیشه معلق می‌گذارد — یک بورد که دیگر هیچ‌وقت ذخیره نمی‌شود.
    const first = log.append("brd_f", new Uint8Array([1]), null);
    const second = log.append("brd_f", new Uint8Array([2]), null);

    await expect(first).rejects.toThrow("دیتابیس رفت");
    await expect(second).resolves.toMatchObject({ seq: 2 });
  });
});

/**
 * ★★ ذخیره‌ی دسته‌ای — [ADR-079](../../../../ARCHITECTURE_DECISIONS.md#adr-079) (M7 ۷٫۵).
 *
 * بارِ ۵۰ نفره روی یک بورد نشان داد صفِ «یکی‌یکی» سقف دارد: هر نوشتن منتظرِ دیسک می‌مانَد، پس
 * بیشتر از ~۱۹۰ تغییر در ثانیه تاخیر را **بی‌کران** بالا می‌برد، با پردازنده‌ای که پر نیست.
 */
describe("★★ ذخیره‌ی دسته‌ای", () => {
  const quiet = createLogger({ level: "fatal" });
  const USER_A = "00000000-0000-4000-8000-00000000000a";
  const GONE = "00000000-0000-4000-8000-0000000000ff";

  it("هر چه حینِ یک نوشتن می‌رسد با **یک** دستورِ بعدی می‌رود، نه یکی‌یکی", async () => {
    const inserts: SentRow[][] = [];
    const log = createPostgresUpdateLog({ pool: racyPool(inserts), logger: quiet });

    await Promise.all(
      Array.from({ length: 100 }, () => log.append("brd_hot", new Uint8Array([1]), null)),
    );

    // اولی تنها و بی‌معطلی می‌رود (بوردِ آرام هیچ تاخیرِ تازه‌ای نمی‌بیند)، ۹۹ تای بعدی با هم.
    expect(inserts.map((rows) => rows.length)).toEqual([1, 99]);
  });

  it("هر صدازننده شماره‌ی **همان** تغییری را می‌گیرد که خودش داده، با کاربرِ خودش", async () => {
    const inserts: SentRow[][] = [];
    const log = createPostgresUpdateLog({ pool: racyPool(inserts), logger: quiet });

    const results = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        log.append("brd_map", new Uint8Array([i]), i % 2 === 0 ? USER_A : null),
      ),
    );

    const written = inserts.flat();
    results.forEach((result, i) => {
      const row = written[result.seq - 1];
      expect(row?.payload[0]).toBe(i);
      expect(row?.user).toBe(i % 2 === 0 ? USER_A : null);
    });
  });

  it("★★ ردیفِ خرابِ یک نفر کارِ بقیه‌ی همان دسته را نمی‌بَرد", async () => {
    // کاربری که وسطِ کار حذف شده: کلیدِ خارجی فقط ردیفِ **او** را نمی‌پذیرد، ولی Postgres کلِ دستور را رد می‌کند.
    const inner = racyPool();
    const pool = {
      query(text: string, params: unknown[]) {
        if (sentRows(params).some((row) => row.user === GONE)) {
          const error = new Error("violates foreign key constraint") as Error & { code: string };
          error.code = "23503";
          return Promise.reject(error);
        }
        return inner.query(text, params);
      },
    } as unknown as pg.Pool;
    const log = createPostgresUpdateLog({ pool, logger: quiet });

    const settled = await Promise.allSettled(
      [null, USER_A, GONE, USER_A, null].map((user, i) =>
        log.append("brd_mixed", new Uint8Array([i]), user),
      ),
    );

    expect(settled.map((s) => s.status)).toEqual([
      "fulfilled",
      "fulfilled",
      "rejected",
      "fulfilled",
      "fulfilled",
    ]);
  });

  it("ولی وقتی خودِ دیتابیس رفته، دسته تکه‌تکه دوباره امتحان **نمی‌شود**", async () => {
    let calls = 0;
    const pool = {
      query: () => {
        calls++;
        return Promise.reject(new Error("connection terminated"));
      },
    } as unknown as pg.Pool;
    const log = createPostgresUpdateLog({ pool, logger: quiet });

    const settled = await Promise.allSettled(
      Array.from({ length: 50 }, () => log.append("brd_down", new Uint8Array([1]), null)),
    );

    expect(settled.every((s) => s.status === "rejected")).toBe(true);
    // ⚠️ وگرنه ۴۹ مهلتِ اتصالِ پشتِ سر هم: چند دقیقه «در حالِ ذخیره» به‌جای «ذخیره نشد».
    expect(calls).toBe(2);
  });

  it("دسته سقف دارد: نه از ۲۵۶ ردیف بیشتر، نه از ۴ مگابایت", async () => {
    const inserts: SentRow[][] = [];
    const log = createPostgresUpdateLog({ pool: racyPool(inserts), logger: quiet });

    await Promise.all(
      Array.from({ length: 300 }, () => log.append("brd_many", new Uint8Array([1]), null)),
    );
    expect(inserts.map((rows) => rows.length)).toEqual([1, 256, 43]);

    inserts.length = 0;
    const big = new Uint8Array(3 * 1024 * 1024);
    await Promise.all(Array.from({ length: 4 }, () => log.append("brd_big", big, null)));
    expect(inserts.map((rows) => rows.length)).toEqual([1, 1, 1, 1]);
  });
});
