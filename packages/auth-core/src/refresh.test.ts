import { describe, expect, it } from "vitest";

import {
  createMemorySessionStore,
  endSession,
  REUSE_GRACE_SECONDS,
  rotateSession,
  startSession,
  type RotateConfig,
} from "./refresh.ts";

const TTL = 3600;
const NOW_MS = 1_700_000_000_000;
const KEY = new Uint8Array(32).fill(7);
/** ساعتِ `seconds` ثانیه بعد از شروع. */
const after = (seconds: number) => ({ clock: () => NOW_MS + seconds * 1000 });

/** مولدِ قطعیِ توکن/خانواده برای تست. */
function seq(prefix: string): () => string {
  let i = 0;
  return () => `${prefix}${String(i++)}`;
}

function cfg(over: Partial<RotateConfig> = {}): RotateConfig {
  return {
    ttlSeconds: TTL,
    successorKey: KEY,
    clock: () => NOW_MS,
    newToken: seq("t"),
    newFamilyId: seq("fam"),
    ...over,
  };
}

describe("refresh — چرخش و تشخیصِ استفاده‌ی مجدد", () => {
  it("startSession توکن می‌دهد و rotate همان sub را برمی‌گرداند", async () => {
    const store = createMemorySessionStore();
    const config = cfg();
    const t0 = await startSession(store, "u1", config);
    const r = await rotateSession(store, t0, config);
    expect(r.sub).toBe("u1");
    expect(r.refreshToken).not.toBe(t0);
  });

  it("زنجیره‌ی چرخش کار می‌کند", async () => {
    const store = createMemorySessionStore();
    const config = cfg();
    const t0 = await startSession(store, "u1", config);
    const r1 = await rotateSession(store, t0, config);
    const r2 = await rotateSession(store, r1.refreshToken, config);
    expect(r2.sub).toBe("u1");
  });

  it("★★ استفاده‌ی مجدد از توکنِ چرخانده‌شده → reuse، و کلِ خانواده می‌سوزد", async () => {
    const store = createMemorySessionStore();
    const config = cfg();
    const t0 = await startSession(store, "u1", config);
    const r1 = await rotateSession(store, t0, config); // t0 حالا چرخیده است

    // مهاجم توکنِ قدیمیِ t0 را، بعد از مهلت، دوباره ارائه می‌کند:
    const late = cfg(after(REUSE_GRACE_SECONDS + 1));
    await expect(rotateSession(store, t0, late)).rejects.toMatchObject({ code: "reuse" });

    // ★ و توکنِ سالمِ r1 هم دیگر کار نمی‌کند — کلِ خانواده باطل شد.
    await expect(rotateSession(store, r1.refreshToken, config)).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("توکنِ ناموجود → invalid", async () => {
    const store = createMemorySessionStore();
    await expect(rotateSession(store, "nope", cfg())).rejects.toMatchObject({ code: "invalid" });
  });

  it("توکنِ منقضی → expired", async () => {
    const store = createMemorySessionStore();
    const t0 = await startSession(store, "u1", cfg({ ttlSeconds: 10 }));
    await expect(
      rotateSession(store, t0, cfg({ clock: () => NOW_MS + 20_000 })),
    ).rejects.toMatchObject({
      code: "expired",
    });
  });
});

/**
 * ★★ جوابِ گم‌شده ([ADR-081](../../../ARCHITECTURE_DECISIONS.md#adr-081)): سرور چرخانده ولی مرورگر توکنِ تازه را
 * نگرفته، پس با همان توکنِ قبلی برمی‌گردد. تا پیش از این، این «دزدی» بود و کاربر بیرون می‌افتاد.
 */
describe("مهلتِ کوتاهِ توکنِ قبلی", () => {
  async function rotatedOnce() {
    const store = createMemorySessionStore();
    const t0 = await startSession(store, "u1", cfg());
    const { refreshToken: t1 } = await rotateSession(store, t0, cfg());
    expect(t1).not.toBe(t0);
    return { store, t0, t1 };
  }

  it("★★ تا پایانِ مهلت همان توکنِ تازه را پس می‌دهد، هرچند بار، و آن توکن کار می‌کند", async () => {
    const { store, t0, t1 } = await rotatedOnce();
    for (const seconds of [0, 1, REUSE_GRACE_SECONDS]) {
      await expect(rotateSession(store, t0, cfg(after(seconds)))).resolves.toEqual({
        sub: "u1",
        refreshToken: t1,
      });
    }
    await expect(rotateSession(store, t1, cfg(after(900)))).resolves.toMatchObject({ sub: "u1" });
  });

  it("★★ مهلت از چرخشِ اول شمرده می‌شود؛ تلاشِ دوباره تمدیدش نمی‌کند", async () => {
    const { store, t0 } = await rotatedOnce();
    await rotateSession(store, t0, cfg(after(REUSE_GRACE_SECONDS - 1)));
    await expect(
      rotateSession(store, t0, cfg(after(REUSE_GRACE_SECONDS + 1))),
    ).rejects.toMatchObject({ code: "reuse" });
  });

  it("★★ توکنِ تازه مصرف شده باشد، یعنی جواب رسیده بود: توکنِ قبلی همان لحظه دزدی است", async () => {
    const { store, t0, t1 } = await rotatedOnce();
    const { refreshToken: t2 } = await rotateSession(store, t1, cfg(after(1)));
    await expect(rotateSession(store, t0, cfg(after(2)))).rejects.toMatchObject({ code: "reuse" });
    await expect(rotateSession(store, t2, cfg(after(3)))).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("★★ دزدی که در مهلت همان توکن را گرفته، با چرخشِ بعدیِ کاربر گیر می‌افتد", async () => {
    const { store, t0, t1 } = await rotatedOnce();
    const { refreshToken: stolen } = await rotateSession(store, t0, cfg(after(5)));
    const { refreshToken: t2 } = await rotateSession(store, t1, cfg(after(900)));
    await expect(rotateSession(store, stolen, cfg(after(1000)))).rejects.toMatchObject({
      code: "reuse",
    });
    await expect(rotateSession(store, t2, cfg(after(1001)))).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("★★ بعد از خروج مهلتی نیست", async () => {
    const { store, t0, t1 } = await rotatedOnce();
    await endSession(store, t1);
    await expect(rotateSession(store, t0, cfg())).rejects.toMatchObject({ code: "invalid" });
  });

  it("توکنِ تازه بدونِ کلیدِ سرور ساختنی نیست، و با کلیدِ دیگر مهلتی نیست", async () => {
    const { store, t0, t1 } = await rotatedOnce();
    const otherKey = cfg({ successorKey: new Uint8Array(32).fill(8) });

    const other = createMemorySessionStore();
    const same = await startSession(other, "u1", cfg());
    expect(same).toBe(t0);
    expect((await rotateSession(other, same, otherKey)).refreshToken).not.toBe(t1);

    await expect(rotateSession(store, t0, otherKey)).rejects.toMatchObject({ code: "reuse" });
  });

  it("ساعتی که عقب رفته مهلت را باز نگه نمی‌دارد", async () => {
    const { store, t0 } = await rotatedOnce();
    await expect(rotateSession(store, t0, cfg(after(-3600)))).rejects.toMatchObject({
      code: "reuse",
    });
  });
});

describe("خروج — endSession", () => {
  it("★★ توکنِ همین نشست دیگر کار نمی‌کند، حتی اگر حینِ خروج چرخیده باشد", async () => {
    const store = createMemorySessionStore();
    const config = cfg();
    const t0 = await startSession(store, "u1", config);
    const r1 = await rotateSession(store, t0, config);

    // مرورگر با توکنِ **قدیمی** خارج می‌شود (پاسخِ چرخش هنوز نرسیده): نشست باید باز هم بسته شود.
    await endSession(store, t0);

    await expect(rotateSession(store, r1.refreshToken, config)).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("نشستِ دستگاه‌های دیگرِ همان کاربر باز می‌مانَد", async () => {
    const store = createMemorySessionStore();
    const config = cfg();
    const laptop = await startSession(store, "u1", config);
    const phone = await startSession(store, "u1", config);

    await endSession(store, laptop);

    await expect(rotateSession(store, phone, config)).resolves.toMatchObject({ sub: "u1" });
  });

  it("توکنِ ناشناخته بی‌اثر است، نه خطا — خروجِ دوباره هم خروج است", async () => {
    const store = createMemorySessionStore();
    await expect(endSession(store, "nope")).resolves.toBeUndefined();
  });
});
