import { databaseEnvSchema, loadEnv } from "@hamboom/config";
import pg from "pg";

import { cleanupSeed, seedBoard, type SeededBoard } from "./rt-seed.ts";

/**
 * یک بوردِ واقعی برای E2Eِ مرورگر می‌سازد یا پاک می‌کند (M7 گام ۱٫۳).
 *
 * ★ چرا یک فرمانِ جدا: `packages/canvas-sync` عمداً `pg` ندارد (سمتِ کلاینت است)، پس تستش نمی‌تواند خودش
 * به Postgres وصل شود. و بدونِ ردیفِ `boards` هیچ updateی ذخیره نمی‌شود (FKِ `0002`)، یعنی کلاینت سالم وصل
 * می‌شود ولی هیچ‌چیز به همتا نمی‌رسد — همان نشانه‌ای که این تست را از M3 قرمز نگه داشته بود.
 *
 *   node --env-file-if-exists=.env scripts/rt-seed-board.ts                  ⇒ یک خط JSON
 *   node --env-file-if-exists=.env scripts/rt-seed-board.ts --cleanup='<همان JSON>'
 */
const env = loadEnv(databaseEnvSchema);
const pool = new pg.Pool({ connectionString: env.DATABASE_URL, ssl: env.DATABASE_SSL, max: 1 });
const cleanup = process.argv
  .find((arg) => arg.startsWith("--cleanup="))
  ?.slice("--cleanup=".length);

try {
  if (cleanup === undefined) {
    process.stdout.write(`${JSON.stringify(await seedBoard(pool))}\n`);
  } else {
    await cleanupSeed(pool, JSON.parse(cleanup) as SeededBoard);
  }
} finally {
  await pool.end();
}
