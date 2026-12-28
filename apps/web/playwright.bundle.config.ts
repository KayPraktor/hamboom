import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

import { defineConfig } from "@playwright/test";

/**
 * E2Eِ محصول روی **باندلِ production** — خروجیِ بورد (M7 فاز ۳)، گالریِ قالب و تکثیر (فاز ۴)، و تاریخچه‌ی نسخه (فاز ۵).
 *
 * روی باندل و نه سرورِ dev، چون بخشِ خروجی یک chunkِ تنبل با فونتِ درون‌خطی است و تصویرِ قالب‌ها فایلِ جدا؛ فقط build نشان می‌دهد
 * که هر دو واقعاً می‌رسند. یک spec تنها: `pnpm --filter @hamboom/web test:e2e:bundle templates`. همه‌چیز را خودش بالا می‌آورد (بدونِ ایمیجِ داکر)؛ فقط `pnpm db:up && pnpm db:migrate` لازم است.
 *
 * تصویر از پشتِ `storage-cors-proxy.ts` می‌آید، مثلِ `playwright.assets.config.ts`: MinIO از هر S3ِ واقعی
 * سخاوتمندتر است و باگِ ۸٫۶ی M6 را پنهان می‌کرد.
 */
// api فقط روی IPv4 گوش می‌دهد؛ با `localhost` هر درخواستِ پروکسی اول به `::1` می‌خورد و خطایش هم دو علت را قاطی می‌کند.
const API = "http://127.0.0.1:15404";
const RT_PORT = "15405";
const WEB = "http://127.0.0.1:15383";
const STORAGE_PORT = "15978";
const STORAGE = `http://127.0.0.1:${STORAGE_PORT}`;
// `global-setup` در همین فرایند اجرا می‌شود و نشانیِ api را از این متغیر می‌خوانَد.
process.env.E2E_API_URL = API;

const ROOT = join(import.meta.dirname, "..", "..");
const upstream =
  process.env.S3_ENDPOINT ?? parseEnv(readFileSync(join(ROOT, ".env"), "utf8")).S3_ENDPOINT;
if (!upstream) throw new Error("`S3_ENDPOINT` در `.env` نیست.");

const OUT_DIR = "node_modules/.cache/e2e-bundle";

export default defineConfig({
  testDir: "./e2e",
  testMatch: [
    "**/dashboard.spec.ts",
    "**/export.spec.ts",
    "**/templates.spec.ts",
    "**/versions.spec.ts",
    "**/comments.spec.ts",
    "**/invite.spec.ts",
    "**/sign-out.spec.ts",
    "**/connection-loss.spec.ts",
    "**/toolbar.spec.ts",
    "**/selection-bar.spec.ts",
    "**/shapes-pen.spec.ts",
    "**/board-view.spec.ts",
  ],
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 90_000,
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  use: {
    baseURL: WEB,
    colorScheme: "light",
    viewport: { width: 1400, height: 900 },
    deviceScaleFactor: 1,
    locale: "fa-IR",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: [
    {
      command: "node e2e/storage-cors-proxy.ts",
      env: { STORAGE_PROXY_PORT: STORAGE_PORT, STORAGE_PROXY_UPSTREAM: upstream },
      url: `${STORAGE}/__storage-proxy-ready`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      // قالب‌ها را خودش منتشر می‌کند (دوباره‌اجرا بی‌اثر است) تا فقط migrate پیش‌نیاز بمانَد.
      command:
        "node --env-file-if-exists=.env scripts/templates-publish.ts && " +
        "node --env-file-if-exists=.env apps/api/src/server.ts",
      cwd: "../..",
      env: {
        PORT: "15404",
        WEB_BASE_URL: WEB,
        S3_ENDPOINT: STORAGE,
        RATE_LIMIT_OTP_MAX: "60",
        // ★ `RATE_LIMIT_MAX` عمداً نیست: همه‌ی این کاربرها یک IP دارند و باید با سقفِ **واقعیِ** محصول کار کنند.
      },
      url: `${API}/readyz`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: "node --env-file-if-exists=.env apps/realtime/src/main.ts",
      cwd: "../..",
      env: { RT_PORT, S3_ENDPOINT: STORAGE },
      url: `http://127.0.0.1:${RT_PORT}/readyz`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command:
        `pnpm run assets && pnpm exec vite build --outDir ${OUT_DIR} --logLevel warn && ` +
        `pnpm exec vite preview --outDir ${OUT_DIR} --host 127.0.0.1 --port 15383 --strictPort`,
      // پیش‌فرضِ production هم‌مبدأ است (`/rt` پشتِ nginx)؛ اینجا nginx نیست.
      env: { VITE_API_TARGET: API, VITE_RT_URL: `ws://127.0.0.1:${RT_PORT}` },
      url: WEB,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
