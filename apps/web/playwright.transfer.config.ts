import { defineConfig } from "@playwright/test";

/**
 * E2Eِ **کارت‌به‌کارت** روی استکِ واقعی — M7 گام ۱٫۲ (ADR-070 و ADR-075).
 *
 * چرا پیکربندیِ جدا: `playwright.config.ts` روی apiای با درگاهِ `mock` اجرا می‌شود و یکی از تست‌هایش به همان
 * بسته است («mock همیشه پرداخت شد می‌گوید»). درگاه در **بوت** انتخاب می‌شود، پس این جریان apiِ خودش را
 * می‌خواهد؛ پورت‌ها هم جدا هستند تا به سرورهای dev که شاید باز باشند وصل نشود.
 *
 * ⚠️ شماره‌ی کارت **ساختگی** است (همان که `billing:transfer` به کار می‌برد)، فقط رقمِ کنترلی‌اش درست است.
 */
const API = "http://localhost:15403";
const WEB = "http://127.0.0.1:15382";
// `global-setup` در همین فرایند اجرا می‌شود و نشانیِ api را از این متغیر می‌خوانَد.
process.env.E2E_API_URL = API;

export default defineConfig({
  testDir: "./e2e",
  testMatch: ["**/transfer.spec.ts"],
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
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
      command: "node --env-file-if-exists=.env apps/api/src/server.ts",
      cwd: "../..",
      env: {
        PORT: "15403",
        WEB_BASE_URL: WEB,
        PAYMENT_PROVIDER: "card_transfer",
        CARD_TRANSFER_CARD_NUMBER: "6037991234567893",
        CARD_TRANSFER_HOLDER_NAME: "آزمونِ کارت‌به‌کارت",
        RATE_LIMIT_OTP_MAX: "60",
      },
      url: `${API}/readyz`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: "pnpm exec vite --port 15382",
      env: { VITE_API_TARGET: API },
      url: WEB,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
