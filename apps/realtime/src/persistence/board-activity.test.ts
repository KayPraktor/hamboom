import type pg from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createLogger } from "../log.ts";
import { ACTIVITY_WINDOW_MS, createPostgresUpdateLog } from "./postgres-update-log.ts";

/**
 * ★ زمانِ آخرین کار روی بورد (`boards.last_activity_at`) — ترتیبِ بوردها در صفحه‌ی اول از همین است.
 *
 * ⚠️ از M3 این ستون فقط لحظه‌ی **ساخت** را داشت و هیچ‌کس بعدش عوضش نمی‌کرد: بوردی که همین امروز رویش کار
 * شده بود زیرِ بوردی می‌نشست که دیروز ساخته و رها شده بود.
 *
 * استخرِ ساختگی اینجا فقط می‌گوید «چه دستوری، کِی، چند بار» زده شد؛ اینکه خودِ دیتابیس زمان را جلو می‌بَرد و قفلِ
 * یک نفرِ دیگر ذخیره را نگه نمی‌دارد در `pnpm rt:batch` سنجیده می‌شود.
 */
const USER = "00000000-0000-4000-8000-00000000000a";
const quiet = createLogger({ level: "fatal" });
const change = new Uint8Array([1]);

/** `onTouch` رفتارِ دیتابیس برای دستورِ زمان است؛ `onInsert` برای خودِ ذخیره. */
function fakePool({
  onTouch = () => Promise.resolve({ rows: [], rowCount: 1 }),
  onInsert = () => Promise.resolve(),
}: { onTouch?: () => Promise<unknown>; onInsert?: () => Promise<void> } = {}) {
  const touched: string[] = [];
  let seq = 0;
  const pool = {
    async query(text: string, params: unknown[]) {
      if (/UPDATE boards\s+SET last_activity_at/.test(text)) {
        touched.push(params[0] as string);
        return onTouch();
      }
      await onInsert();
      const rows = Array.from({ length: (params.length - 1) / 3 }, () => ({
        seq: String(++seq),
        created_at: new Date(0),
      }));
      return { rows, rowCount: rows.length };
    },
  } as unknown as pg.Pool;
  return { pool, touched };
}

describe("زمانِ آخرین کار روی بورد", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("تغییرِ یک کاربر زمانِ همان بورد را جلو می‌بَرد", async () => {
    const { pool, touched } = fakePool();
    const log = createPostgresUpdateLog({ pool, logger: quiet });

    await log.append("brd_a", change, USER);

    expect(touched).toEqual(["brd_a"]);
  });

  it("صد تغییرِ پشتِ سرِ هم یک بار می‌نویسد، نه صد بار؛ و کارِ بعد از آن بازه دوباره حساب است", async () => {
    const { pool, touched } = fakePool();
    const log = createPostgresUpdateLog({ pool, logger: quiet });

    await Promise.all(Array.from({ length: 100 }, () => log.append("brd_a", change, USER)));
    await log.append("brd_b", change, USER);
    expect(touched).toEqual(["brd_a", "brd_b"]);

    await vi.advanceTimersByTimeAsync(ACTIVITY_WINDOW_MS);
    await log.append("brd_a", change, USER);
    expect(touched).toEqual(["brd_a", "brd_b", "brd_a"]);
  });

  it("نوشتنِ جبرانیِ خودِ سرور کارِ کسی نیست", async () => {
    const { pool, touched } = fakePool();
    const log = createPostgresUpdateLog({ pool, logger: quiet });

    await log.append("brd_a", change, null);

    expect(touched).toEqual([]);
  });

  it("تغییری که ذخیره نشد زمان را جلو نمی‌بَرد", async () => {
    const { pool, touched } = fakePool({
      onInsert: () => Promise.reject(new Error("دیتابیس رفت")),
    });
    const log = createPostgresUpdateLog({ pool, logger: quiet });

    await expect(log.append("brd_a", change, USER)).rejects.toThrow("دیتابیس رفت");

    expect(touched).toEqual([]);
  });

  it("★★ شکست یا معطلیِ نوشتنِ زمان، «ذخیره شد» را نه خراب می‌کند نه عقب می‌اندازد", async () => {
    const failing = fakePool({ onTouch: () => Promise.reject(new Error("خراب")) });
    const stuck = fakePool({ onTouch: () => new Promise(() => undefined) });

    for (const { pool, touched } of [failing, stuck]) {
      const log = createPostgresUpdateLog({ pool, logger: quiet });
      await expect(log.append("brd_a", change, USER)).resolves.toMatchObject({ seq: 1 });
      // و تغییرِ بعدیِ همان بورد هم پشتش نمی‌مانَد.
      await expect(log.append("brd_a", change, USER)).resolves.toMatchObject({ seq: 2 });
      expect(touched).toEqual(["brd_a"]);
    }
  });
});
