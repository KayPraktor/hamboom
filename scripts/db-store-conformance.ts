/**
 * conformanceِ پورت‌های store روی Postgresِ زنده + ★★ **تستِ اتمیکِ دو-چرخشِ همزمان** — گام ۵٫۲.
 *
 * ── چرا این اسکریپت، و چرا حیاتی است ──────────────────────────────────
 *
 * ۱. **conformanceِ مشترک:** همان case‌هایی که در verify روی `createMemory*Store` سبزند، اینجا روی
 *    `createPg*Store` اجرا می‌شوند. اگر PG و memory از هم واگرا شوند، یکی قرمز می‌شود — «انحرافِ
 *    پیاده‌سازی» را می‌گیرد (قیدِ صریحِ مالک).
 *
 * ۲. ★★ **اتمیک‌بودنِ چرخش:** N چرخشِ **همزمان** روی یک توکن. با `SELECT … FOR UPDATE` فقط **یکی** می‌چرخاند و
 *    بقیه همان توکنِ تازه را پس می‌گیرند ([ADR-081](../ARCHITECTURE_DECISIONS.md#adr-081)). این **همان خانواده‌ی باگِ
 *    `seq` در M2** است که زیرِ همزمانی ۴۳ از ۵۰۰ append را بی‌صدا می‌خورد — پس واقعی است، نه اختیاری.
 *
 *    ⚠️ **اثباتِ خودآزمون:** اگر `FOR UPDATE` را از `findByHash` برداری، چند چرخش هم‌زمان توکن را نچرخیده می‌بینند
 *    و ایندکسِ یکتا همه جز یکی را با خطا می‌اندازد → این چک **قرمز** می‌شود.
 *
 * مثلِ `db:smoke`/`db:fk-test` به Postgresِ زنده نیاز دارد و skip نمی‌شود.
 * اجرا: `pnpm db:store-test` (بعد از `pnpm db:up && pnpm db:migrate`).
 */
import { randomUUID } from "node:crypto";

import { RefreshError, REUSE_GRACE_SECONDS, rotateSession, startSession } from "@hamboom/auth-core";
import { databaseEnvSchema, loadEnv } from "@hamboom/config";

import { createPgOtpStore } from "../apps/api/src/adapters/otp-store.ts";
import { otpPurposeCases, otpStoreCases } from "../apps/api/src/adapters/otp-store.conformance.ts";
import { createPgSessionStore } from "../apps/api/src/adapters/session-store.ts";
import { sessionStoreCases } from "../apps/api/src/adapters/session-store.conformance.ts";
import { createDbPool } from "../apps/api/src/plugins/db.ts";
import type pg from "pg";

const CONCURRENCY = 10;
const SUCCESSOR_KEY = new Uint8Array(32).fill(7);

interface Result {
  name: string;
  ok: boolean;
  detail: string;
}

/** یک چرخش در تراکنشِ خودش — دقیقاً منطقِ endpointِ `/auth/refresh` (commit-on-reuse). توکنِ تازه یا کدِ رد. */
async function rotateOnce(pool: pg.Pool, rawToken: string, ttl: number): Promise<string> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    try {
      const { refreshToken } = await rotateSession(createPgSessionStore(client), rawToken, {
        ttlSeconds: ttl,
        successorKey: SUCCESSOR_KEY,
      });
      await client.query("COMMIT");
      return refreshToken;
    } catch (error) {
      if (error instanceof RefreshError) {
        if (error.code === "reuse") {
          await client.query("COMMIT"); // سوزاندنِ خانواده باید بماند
          return "reuse";
        }
        await client.query("ROLLBACK");
        return error.code;
      }
      await client.query("ROLLBACK");
      throw error;
    }
  } finally {
    client.release();
  }
}

/** تعدادِ ردیف‌های خانواده‌ی این نشست، و چندتایشان هنوز زنده‌اند. */
async function familyOf(pool: pg.Pool, familyId: string): Promise<{ all: number; live: number }> {
  const { rows } = await pool.query<{ all: number; live: number }>(
    `SELECT count(*)::int AS all,
            count(*) FILTER (WHERE rotated_at IS NULL AND revoked_at IS NULL)::int AS live
       FROM auth_sessions WHERE family_id = $1`,
    [familyId],
  );
  return rows[0]!;
}

async function testConcurrentRotate(pool: pg.Pool, userId: string): Promise<Result[]> {
  const familyId = randomUUID();
  const rootToken = await startSession(createPgSessionStore(pool), userId, {
    ttlSeconds: 3600,
    newFamilyId: () => familyId,
  });

  // ★ N چرخشِ همزمانِ **همان** توکن. خطای دیتابیس هم یک نتیجه است، نه سقوطِ سنجه.
  const outcomes = await Promise.all(
    Array.from({ length: CONCURRENCY }, () =>
      rotateOnce(pool, rootToken, 3600).catch((error: unknown) => `error:${String(error)}`),
    ),
  );
  const distinct = [...new Set(outcomes)];
  const family = await familyOf(pool, familyId);
  const oneToken = distinct.length === 1 && distinct[0]!.length === 43;

  // ★ بعد از مهلت همان توکنِ قبلی دزدی است و همه را می‌سوزاند، در دیتابیس.
  await pool.query(
    "UPDATE auth_sessions SET rotated_at = now() - make_interval(secs => $2) WHERE family_id = $1 AND rotated_at IS NOT NULL",
    [familyId, REUSE_GRACE_SECONDS + 5],
  );
  const late = await rotateOnce(pool, rootToken, 3600);
  const burned = await familyOf(pool, familyId);

  return [
    {
      name: `atomicity — ${CONCURRENCY} چرخشِ همزمانِ یک توکن → یک چرخش، و همه همان توکنِ تازه را می‌گیرند`,
      ok: oneToken && family.all === 2 && family.live === 1,
      detail: `نتیجه‌های متفاوت=${distinct.length} (باید ۱)؛ ردیف=${family.all} (باید ۲)؛ زنده=${family.live} (باید ۱)${
        oneToken ? "" : `  ← ${distinct.map((o) => o.slice(0, 90)).join(" · ")}`
      }`,
    },
    {
      name: "★★ توکنِ قبلی بعد از مهلت → reuse، و هیچ ردیفِ زنده‌ای نمی‌مانَد",
      ok: late === "reuse" && burned.live === 0,
      detail: `نتیجه=${late.length === 43 ? "توکن" : late}؛ زنده=${burned.live}`,
    },
  ];
}

/**
 * ★★ تستِ **قطعیِ** قفل — برخلافِ `testConcurrentRotate` که به تایمینگ وابسته است (چون
 * قفلِ نوشتنِ `markUsed` هم تا حدی سریالی می‌کند)، این مستقیم می‌سنجد که `findByHash`ِ **دومِ**
 * همزمان تا commit/rollbackِ اولی **بلاک** می‌شود. بردنِ `FOR UPDATE` این را **قطعاً** قرمز می‌کند:
 * بدونِ قفلِ خواندن، خواننده‌ی دوم بی‌درنگ برمی‌گردد و ردیف را نچرخیده می‌بیند — همان حفره.
 *
 * ★ و `peek` برعکس: باید از کنارِ همان قفل رد شود، وگرنه تلاشِ دوباره و خروجِ هم‌زمان به بن‌بست می‌رسند.
 */
async function testForUpdateLocks(pool: pg.Pool, userId: string): Promise<Result[]> {
  // ★ مستقیم insert/findByHash روی یک `tokenHash` مشترک (نه startSize که توکنِ **خام** می‌دهد و
  //    findByHash **هش** می‌خواهد). این‌طور دقیقاً همان متدی که قفل می‌گذارد را می‌سنجیم.
  const tokenHash = randomUUID();
  await createPgSessionStore(pool).insert({
    tokenHash,
    familyId: randomUUID(),
    sub: userId,
    rotatedAt: null,
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
  });

  const c1 = await pool.connect();
  const c2 = await pool.connect();
  try {
    await c1.query("BEGIN");
    await c2.query("BEGIN");

    // c1 سطر را با findByHash (FOR UPDATE) قفل می‌کند.
    const r1 = await createPgSessionStore(c1).findByHash(tokenHash);
    if (r1 === null) {
      return [
        { name: "atomicity — قفلِ خواندن", ok: false, detail: "c1 نتوانست ردیف را پیدا کند" },
      ];
    }
    const peeked = await Promise.race([
      createPgSessionStore(pool)
        .peek(tokenHash)
        .then((r) => r !== null),
      new Promise<false>((resolve) => setTimeout(() => resolve(false), 400)),
    ]);

    // c2 همان را می‌خواند — با FOR UPDATE باید تا آزادشدنِ قفلِ c1 معطل بماند.
    let c2Resolved = false;
    const c2Find = createPgSessionStore(c2)
      .findByHash(tokenHash)
      .then(() => {
        c2Resolved = true;
      });

    await new Promise((resolve) => setTimeout(resolve, 400));
    const blocked = !c2Resolved;

    await c1.query("ROLLBACK"); // قفل آزاد → c2 ادامه می‌یابد
    await c2Find;
    await c2.query("ROLLBACK");

    return [
      {
        name: "atomicity — findByHashِ دومِ همزمان با FOR UPDATE بلاک می‌شود (قطعی)",
        ok: blocked,
        detail: blocked
          ? "c2 تا rollbackِ c1 معطل ماند — قفلِ سطرِ خواندن کار می‌کند"
          : "c2 بی‌درنگ برگشت — FOR UPDATE شکسته؟ دو خواننده ردیف را نچرخیده می‌بینند (خانواده‌ی باگِ seq)",
      },
      {
        name: "peek پشتِ همان قفل نمی‌ایستد (قطعی)",
        ok: peeked,
        detail: peeked ? "بی‌درنگ خواند" : "پشتِ قفل ماند — خروجِ هم‌زمان می‌تواند به بن‌بست برسد",
      },
    ];
  } finally {
    c1.release();
    c2.release();
  }
}

async function main(): Promise<void> {
  const env = loadEnv(databaseEnvSchema);
  const pool = createDbPool({
    connectionString: env.DATABASE_URL,
    ssl: env.DATABASE_SSL,
    poolMax: 20,
  });

  const results: Result[] = [];
  const userId = randomUUID();
  await pool.query(
    "INSERT INTO users (id, display_name, presence_color) VALUES ($1, 'store conformance', '#000000')",
    [userId],
  );

  try {
    const sessionStore = createPgSessionStore(pool);
    for (const c of sessionStoreCases) {
      try {
        await c.run(sessionStore, userId);
        results.push({ name: `session/${c.name}`, ok: true, detail: "" });
      } catch (error) {
        results.push({ name: `session/${c.name}`, ok: false, detail: String(error) });
      }
    }

    const otpStore = createPgOtpStore(pool);
    for (const c of otpStoreCases) {
      try {
        await c.run(otpStore);
        results.push({ name: `otp/${c.name}`, ok: true, detail: "" });
      } catch (error) {
        results.push({ name: `otp/${c.name}`, ok: false, detail: String(error) });
      }
    }

    // ★★ M6 فاز ۳ — دو هدف روی **یک جدول**: فقط ستونِ `purpose` جدایشان می‌کند.
    const loginStore = createPgOtpStore(pool, "login");
    const stepUpStore = createPgOtpStore(pool, "admin_step_up");
    for (const c of otpPurposeCases) {
      try {
        await c.run(loginStore, stepUpStore);
        results.push({ name: `otp-purpose/${c.name}`, ok: true, detail: "" });
      } catch (error) {
        results.push({ name: `otp-purpose/${c.name}`, ok: false, detail: String(error) });
      }
    }

    results.push(...(await testForUpdateLocks(pool, userId))); // ★ FOR UPDATE را قطعی می‌سنجد
    results.push(...(await testConcurrentRotate(pool, userId))); // end-to-end: دقیقاً یک چرخش
  } finally {
    await pool.query("DELETE FROM users WHERE id = $1", [userId]); // cascade → auth_sessions
    await pool.query("DELETE FROM otp_challenges WHERE destination LIKE 'conftest-%'");
    await pool.end();
  }

  for (const r of results) {
    console.log(`${r.ok ? "✔" : "✖"} ${r.name}${r.detail ? `\n    ${r.detail}` : ""}`);
  }
  const failed = results.filter((r) => !r.ok);
  if (failed.length > 0) {
    console.error(`\n✖ ${failed.length} از ${results.length} چک افتاد.`);
    process.exit(1);
  }
  console.log(
    `\n✔ همه‌ی ${results.length} چک سبز — conformanceِ PG↔memory + اتمیک‌بودنِ ${CONCURRENCY}-چرخشِ همزمان (نه ادعا).`,
  );
}

await main();
