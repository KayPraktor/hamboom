/**
 * ★★ نسخه‌ی خودکارِ شبانه — M7 گامِ ۵٫۳، [ADR-077](../ARCHITECTURE_DECISIONS.md#adr-077).
 *
 * ```bash
 * pnpm boards:auto-version                      # هر بوردی که از آخرین نسخه‌اش عوض شده
 * pnpm boards:auto-version -- --board=<شناسه>   # فقط همین‌ها (قابلِ تکرار)
 * ```
 *
 * کانتینرِ یک‌بارمصرف از cronِ VM ([ADR-062](../ARCHITECTURE_DECISIONS.md#adr-062))، پیش از پشتیبانِ شبانه تا نسخه‌ی امشب هم در آن
 * باشد. دوباره‌اجرا بی‌اثر است. بوردها یکی‌یکی باز می‌شوند، چون سندِ باز ~۲۰ برابرِ بایتش حافظه می‌گیرد.
 *
 * ⚠️ بوردی که خوانده نشود بقیه را متوقف نمی‌کند، ولی کدِ خروج ۱ می‌شود تا cron بی‌صدا نماند.
 */
import { databaseEnvSchema, loadEnv, s3EnvSchema } from "@hamboom/config";
import { createS3ObjectStore } from "@hamboom/storage";

import { createDbPool } from "../apps/api/src/plugins/db.ts";
import { boardsNeedingVersion, saveVersion } from "../apps/api/src/services/board-versions.ts";

const env = loadEnv(databaseEnvSchema.and(s3EnvSchema));
const only = process.argv
  .slice(2)
  .flatMap((a) => (a.startsWith("--board=") ? [a.slice("--board=".length)] : []));
const pool = createDbPool({
  connectionString: env.DATABASE_URL,
  ssl: env.DATABASE_SSL,
  poolMax: 2,
});
const snapshots = createS3ObjectStore({
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  accessKeyId: env.S3_ACCESS_KEY_ID,
  secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
  defaultPresignTtl: env.S3_PRESIGN_TTL_SECONDS,
  bucket: env.S3_BUCKET_SNAPSHOTS,
});

let saved = 0;
let failed = 0;
try {
  const changed = await boardsNeedingVersion(pool);
  for (const boardId of only.length === 0 ? changed : changed.filter((id) => only.includes(id))) {
    try {
      await saveVersion(pool, snapshots, boardId, { kind: "auto", label: null, userId: null });
      saved += 1;
    } catch (error) {
      failed += 1;
      console.error(`✖ ${boardId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
} finally {
  await pool.end();
}

console.log(`نسخه‌ی خودکار: ${String(saved)} بورد ثبت شد · ${String(failed)} ناموفق.`);
process.exitCode = failed === 0 ? 0 : 1;
