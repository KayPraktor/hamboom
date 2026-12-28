import { randomUUID } from "node:crypto";

import type { SessionStore } from "@hamboom/auth-core";

/**
 * سوییتِ **conformanceِ مشترکِ** پورتِ `SessionStore` — قیدِ صریحِ مالک (۵٫۲).
 *
 * ★ همان قراردادِ رفتاری روی **هر دو** پیاده‌سازی اجرا می‌شود: `createMemorySessionStore` (در verify،
 * بدونِ DB) و `createPgSessionStore` (در `db:store-test`، روی Postgresِ زنده). اگر PG و memory از هم
 * واگرا شوند، یکی از این‌ها قرمز می‌شود — همان چیزی که «انحرافِ پیاده‌سازی» را می‌گیرد.
 *
 * هر case idهای یکتای خودش را می‌سازد، پس روی یک storeِ مشترک هم بی‌تداخل است. `sub` از بیرون می‌آید
 * چون PG یک FK به `users` دارد (باید کاربرِ واقعی باشد)؛ memory هر رشته‌ای را می‌پذیرد.
 */

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

const nowSec = (): number => Math.floor(Date.now() / 1000);

export interface StoreCase {
  name: string;
  run: (store: SessionStore, sub: string) => Promise<void>;
}

export const sessionStoreCases: StoreCase[] = [
  {
    name: "insert سپس findByHash رکورد را با فیلدهای درست می‌دهد (نچرخیده)",
    run: async (store, sub) => {
      const tokenHash = randomUUID();
      const familyId = randomUUID();
      const expiresAt = nowSec() + 1000;
      await store.insert({ tokenHash, familyId, sub, rotatedAt: null, expiresAt });
      const rec = await store.findByHash(tokenHash);
      assert(rec !== null, "رکوردِ درج‌شده باید پیدا شود");
      assert(rec!.tokenHash === tokenHash, "tokenHash");
      assert(rec!.familyId === familyId, "familyId");
      assert(rec!.sub === sub, "sub");
      assert(rec!.rotatedAt === null, "توکنِ تازه نباید چرخیده باشد");
      assert(rec!.expiresAt === expiresAt, `expiresAt (${rec!.expiresAt} ≠ ${expiresAt})`);
    },
  },
  {
    name: "findByHashِ ناشناخته → null",
    run: async (store) => {
      assert((await store.findByHash(randomUUID())) === null, "توکنِ ناشناخته باید null بدهد");
    },
  },
  {
    name: "markUsed → findِ بعدی همان زمانِ چرخش را می‌دهد",
    run: async (store, sub) => {
      const tokenHash = randomUUID();
      await store.insert({
        tokenHash,
        familyId: randomUUID(),
        sub,
        rotatedAt: null,
        expiresAt: nowSec() + 1000,
      });
      const at = nowSec() - 7;
      await store.markUsed(tokenHash, at);
      const rec = await store.findByHash(tokenHash);
      assert(rec?.rotatedAt === at, `زمانِ چرخش (${String(rec?.rotatedAt)} ≠ ${String(at)})`);
    },
  },
  {
    // ★ ADR-081: مهلتِ توکنِ قبلی با همین یکی می‌فهمد توکنِ تازه هنوز دست‌نخورده است یا نه.
    name: "peek همان findByHash است: زنده، چرخیده، ناشناخته، سوخته",
    run: async (store, sub) => {
      const tokenHash = randomUUID();
      const familyId = randomUUID();
      const expiresAt = nowSec() + 1000;
      assert((await store.peek(tokenHash)) === null, "ناشناخته باید null بدهد");
      await store.insert({ tokenHash, familyId, sub, rotatedAt: null, expiresAt });
      const rec = await store.peek(tokenHash);
      assert(rec?.sub === sub && rec.familyId === familyId, "فیلدهای رکورد");
      assert(rec?.rotatedAt === null, "نچرخیده");
      const at = nowSec();
      await store.markUsed(tokenHash, at);
      assert((await store.peek(tokenHash))?.rotatedAt === at, "چرخیده");
      await store.burnFamily(familyId);
      assert((await store.peek(tokenHash)) === null, "سوخته باید null بدهد");
    },
  },
  {
    name: "burnFamily → توکن‌های آن خانواده دیگر پیدا نمی‌شوند",
    run: async (store, sub) => {
      const familyId = randomUUID();
      const t1 = randomUUID();
      const t2 = randomUUID();
      await store.insert({
        tokenHash: t1,
        familyId,
        sub,
        rotatedAt: null,
        expiresAt: nowSec() + 1000,
      });
      await store.insert({
        tokenHash: t2,
        familyId,
        sub,
        rotatedAt: null,
        expiresAt: nowSec() + 1000,
      });
      await store.burnFamily(familyId);
      assert((await store.findByHash(t1)) === null, "t1 بعد از burn باید null");
      assert((await store.findByHash(t2)) === null, "t2 بعد از burn باید null");
    },
  },
  {
    name: "burnFamily فقط خانواده‌ی داده‌شده را می‌سوزاند، نه بقیه",
    run: async (store, sub) => {
      const famA = randomUUID();
      const famB = randomUUID();
      const tA = randomUUID();
      const tB = randomUUID();
      await store.insert({
        tokenHash: tA,
        familyId: famA,
        sub,
        rotatedAt: null,
        expiresAt: nowSec() + 1000,
      });
      await store.insert({
        tokenHash: tB,
        familyId: famB,
        sub,
        rotatedAt: null,
        expiresAt: nowSec() + 1000,
      });
      await store.burnFamily(famA);
      assert((await store.findByHash(tA)) === null, "خانواده‌ی A باید سوخته باشد");
      assert((await store.findByHash(tB)) !== null, "خانواده‌ی B باید دست‌نخورده بماند");
    },
  },
  {
    // ★ M6 ۵٫۲ (ADR-066 §۴): تعلیق همه‌ی خانواده‌های کاربر را می‌سوزاند — دو خانواده، دو دستگاه.
    name: "★ revokeAllForUser: هر دو خانواده‌ی کاربر می‌سوزند، تعداد برمی‌گردد، بارِ دوم صفر",
    run: async (store, sub) => {
      // ★ وضعیتِ پاک: caseهای قبلی روی همان sub نشستِ زنده گذاشته‌اند؛ عددِ این case باید دقیق باشد.
      await store.revokeAllForUser(sub);
      const t1 = randomUUID();
      const t2 = randomUUID();
      await store.insert({
        tokenHash: t1,
        familyId: randomUUID(),
        sub,
        rotatedAt: null,
        expiresAt: nowSec() + 1000,
      });
      await store.insert({
        tokenHash: t2,
        familyId: randomUUID(),
        sub,
        rotatedAt: null,
        expiresAt: nowSec() + 1000,
      });
      // یک ردیفِ **چرخانده‌شده** هم هست: می‌سوزد ولی در عدد نمی‌آید (عدد = نشست‌های زنده، یافته‌ی ۵٫۵).
      const t3 = randomUUID();
      await store.insert({
        tokenHash: t3,
        familyId: randomUUID(),
        sub,
        rotatedAt: null,
        expiresAt: nowSec() + 1000,
      });
      await store.markUsed(t3, nowSec());
      const n = await store.revokeAllForUser(sub);
      assert(n === 2, `باید دقیقاً ۲ نشستِ زنده شمرده شود، نه ردیفِ چرخانده (${String(n)})`);
      assert((await store.findByHash(t1)) === null, "t1 بعد از revokeAll باید null");
      assert((await store.findByHash(t2)) === null, "t2 بعد از revokeAll باید null");
      assert((await store.findByHash(t3)) === null, "t3 (چرخانده) هم باید سوخته باشد");
      assert((await store.revokeAllForUser(sub)) === 0, "بارِ دوم باید صفر باشد (idempotent)");
    },
  },
];
