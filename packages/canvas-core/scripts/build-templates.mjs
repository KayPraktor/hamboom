#!/usr/bin/env node
/* global window -- بدنه‌ی `page.evaluate` در مرورگر اجرا می‌شود */
/**
 * سازنده‌ی قالب‌های آماده — M7 گامِ ۴٫۵.
 *
 * تعریف‌ها (`dev/templates/`) را در Chromiumِ واقعی اجرا می‌کند و دو چیز می‌نویسد: سندِ هر قالب در `apps/api/templates/<slug>.json`
 * (که `scripts/templates-publish.ts` منتشر می‌کند) و تصویرِ گالری در `apps/web/src/dashboard/templates/<slug>.png`.
 *
 * اجرا (از ریشه): `pnpm templates:build` · `-- --check` چیزی نمی‌نویسد و اگر JSON کهنه باشد قرمز می‌شود.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";
import { createServer } from "vite";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = resolve(ROOT, "../../apps/api/templates");
const THUMBNAILS = resolve(ROOT, "../../apps/web/src/dashboard/templates");
const PORT = 15182;
const check = process.argv.includes("--check");

const server = await createServer({
  configFile: resolve(ROOT, "vite.config.ts"),
  logLevel: "error",
  server: { port: PORT, strictPort: true, host: "127.0.0.1" },
});
await server.listen();
const browser = await chromium.launch();
let stale = 0;
try {
  const page = await browser.newPage();
  // خطای صفحه همان لحظه می‌شکند، نه بعد از یک دقیقه انتظار.
  const broken = new Promise((_, reject) => page.once("pageerror", reject));
  await page.goto(`http://127.0.0.1:${PORT}/#templates`);
  await Promise.race([broken, page.waitForFunction(() => Boolean(window.__hbTemplates))]);
  const built = await page.evaluate(() => window.__hbTemplates());

  mkdirSync(DOCS, { recursive: true });
  mkdirSync(THUMBNAILS, { recursive: true });
  for (const [order, { thumbnail, elements, ...meta }] of built.entries()) {
    const file = resolve(DOCS, `${meta.slug}.json`);
    // هر عنصر یک خط: diff خوانا می‌مانَد و فایل سه برابر نمی‌شود.
    const head = JSON.stringify({ ...meta, order }, null, 2).slice(0, -2);
    const body = elements.map((e) => `    ${JSON.stringify(e)}`).join(",\n");
    const text = `${head},\n  "elements": [\n${body}\n  ]\n}\n`;
    let current = "";
    try {
      current = readFileSync(file, "utf8").replaceAll("\r\n", "\n");
    } catch {
      // فایلِ تازه
    }
    const same = current === text;
    if (!same) stale += 1;
    if (!check) {
      if (!same) writeFileSync(file, text);
      writeFileSync(resolve(THUMBNAILS, `${meta.slug}.png`), Buffer.from(thumbnail, "base64"));
    }
    const png = Math.round((thumbnail.length * 0.75) / 1024);
    console.log(
      `${same ? "=" : check ? "✖" : "✔"} ${meta.slug} — ${elements.length} عنصر · ${Math.round(text.length / 1024)}KB · تصویر ${png}KB`,
    );
  }
} finally {
  await browser.close();
  await server.close();
}
if (check && stale > 0) {
  console.error(`\n✖ ${stale} قالب با تعریفش یکی نیست؛ «pnpm templates:build» را بزن.`);
  process.exitCode = 1;
}
