/**
 * ★★ نگهداشتِ تاریخچه‌ی نسخه — M7 گامِ ۵٫۵، [ADR-077](../ARCHITECTURE_DECISIONS.md#adr-077).
 *
 * ```bash
 * pnpm infra:purge-versions                # فقط گزارش
 * pnpm infra:purge-versions -- --delete    # ⚠️ واقعاً پاک می‌کند
 * ```
 *
 * مهلت از پلن می‌آید (رایگان و شخصی ۷، حرفه‌ای ۳۰، تیمی ۹۰ روز) و پرچمِ `--days` عمداً نیست: این عدد روی صفحه‌ی قیمت به مشتری
 * فروخته شده. قاعده‌اش `VERSION_EXPIRY_SQL` است، همان که api با آن نسخه‌ی منقضی را نشان نمی‌دهد؛ پس این اسکریپت هرگز چیزی را
 * پاک نمی‌کند که کاربر هنوز می‌بیند.
 *
 * ⚠️ فقط ردیف را پاک می‌کند. فایل‌ها با `infra:sweep-orphans -- --delete` می‌روند، پس در cron پیش از آن می‌آید.
 */
import { databaseEnvSchema, loadEnv } from "@hamboom/config";

import { createDbPool } from "../apps/api/src/plugins/db.ts";
import {
  countExpiredVersions,
  deleteExpiredVersions,
} from "../apps/api/src/services/board-versions.ts";

const env = loadEnv(databaseEnvSchema);
const pool = createDbPool({
  connectionString: env.DATABASE_URL,
  ssl: env.DATABASE_SSL,
  poolMax: 1,
});
try {
  const { versions, bytes } = await countExpiredVersions(pool);
  console.log(`نسخه‌ی منقضی: ${String(versions)} · ${(bytes / 1024 / 1024).toFixed(1)}MB`);
  if (process.argv.includes("--delete")) {
    console.log(`✔ ${String(await deleteExpiredVersions(pool))} ردیف پاک شد.`);
    console.log("گامِ دوم، برای فایل‌ها: pnpm infra:sweep-orphans -- --delete");
  } else if (versions > 0) {
    console.log("⊘ هیچ چیزی پاک نشد. برای حذفِ واقعی: `-- --delete`");
  }
} finally {
  await pool.end();
}
