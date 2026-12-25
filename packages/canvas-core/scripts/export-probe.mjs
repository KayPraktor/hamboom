#!/usr/bin/env node
/* global window -- بدنه‌ی `page.evaluate` در مرورگر اجرا می‌شود */
/**
 * سنجه‌ی خروجی — M7 گام ۲٫۱ و ۳٫۳. دموی **ساخته‌شده** را در Chromiumِ واقعی باز می‌کند و زمان، حجم و حافظه‌ی
 * `exportBoard`ِ محصول را روی بوردِ بزرگ می‌دهد. درستیِ خودِ فایل کارِ `e2e/export.spec.ts` است.
 *
 * اجرا (از ریشه): `pnpm --filter @hamboom/canvas-core probe:export`
 *
 * ★ ادعای «صفر درخواستِ بیرونی» یک کنترل دارد: دارایی‌های فونت عمداً ۴۰۴ می‌شوند و همان شمارنده باید `esm.sh`
 * را ببیند. درخواستِ بیرونی شمرده و **قطع** می‌شود؛ هیچ‌چیز واقعاً بیرون نمی‌رود.
 */
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";
import { build, preview } from "vite";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const configFile = resolve(ROOT, "vite.config.ts");
const PORT = 15181;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const SIZES = (process.env.EXPORT_SIZES ?? "500,5000").split(",").map(Number);
const MB = 1024 * 1024;

await build({ configFile, logLevel: "error" });
const server = await preview({
  configFile,
  logLevel: "error",
  preview: { port: PORT, strictPort: true, host: "127.0.0.1" },
});
const browser = await chromium.launch();

/** حافظه‌ی خصوصیِ همه‌ی فرایندهای همین مرورگر، هر ~۶۰ms؛ `measure` بیشینه‌ی افزایش را می‌دهد. */
async function startMemorySampler() {
  if (process.platform !== "win32") return null;
  const session = await browser.newBrowserCDPSession();
  const readPids = async () =>
    (await session.send("SystemInfo.getProcessInfo")).processInfo.map((p) => p.id);
  const pids = await readPids();
  const script = `$ids=@(${pids.join(",")}); while($true){ $s=0; foreach($p in (Get-Process -Id $ids -ErrorAction SilentlyContinue)){ $s+=$p.PrivateMemorySize64 }; [Console]::Out.WriteLine($s); Start-Sleep -Milliseconds 30 }`;
  const child = spawn("powershell.exe", ["-NoProfile", "-Command", script], {
    stdio: ["ignore", "pipe", "ignore"],
  });
  let latest = 0;
  let peak = 0;
  child.stdout.on("data", (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (line === "") continue;
      latest = Number(line);
      peak = Math.max(peak, latest);
    }
  });
  while (latest === 0) await new Promise((r) => setTimeout(r, 50));
  return {
    async measure(run) {
      await new Promise((r) => setTimeout(r, 400));
      const before = latest;
      peak = latest;
      const result = await run();
      await new Promise((r) => setTimeout(r, 120));
      return { result, extraMb: Math.round((peak - before) / MB) };
    },
    stop: () => child.kill(),
  };
}

async function openProbe({ breakAssets = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const external = [];
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith("http") && !url.startsWith(ORIGIN)) {
      external.push(url);
      return route.abort();
    }
    if (breakAssets && url.includes("/excalidraw-assets/")) return route.fulfill({ status: 404 });
    return route.continue();
  });
  await page.goto(`${ORIGIN}/#export`);
  await page.waitForFunction(() => Boolean(window.__hbExport));
  const call = (name, ...args) =>
    page.evaluate(([n, a]) => window.__hbExport[n](...a), [name, args]);
  return { context, page, external, call };
}

const round = (n) => Math.round(n);
let failures = 0;
function check(label, ok, detail) {
  if (!ok) failures++;
  console.log(`${ok ? "✔" : "✖"} ${label} — ${detail}`);
}

try {
  const { context, external, call } = await openProbe();
  const sampler = await startMemorySampler();
  const withMemory = async (run) =>
    sampler ? sampler.measure(run) : { result: await run(), extraMb: Number.NaN };
  for (const size of SIZES) {
    const count = await call("useGrid", size);
    console.log(`\n── ${count} عنصر ──`);
    for (const options of [
      { format: "svg" },
      { format: "png", scale: 1 },
      { format: "png", scale: 2 },
      { format: "png", scale: 3 },
      { format: "pdf", scale: 1 },
      { format: "pdf", scale: 3 },
    ]) {
      const { result: r, extraMb } = await withMemory(() => call("measure", options));
      const asked = options.scale ? ` ${options.scale}×` : "";
      const reduced = options.scale && r.scale < options.scale ? ` ⇒ ${r.scale.toFixed(2)}×` : "";
      console.log(
        `${options.format.toUpperCase()}${asked}${reduced}: ${round(r.ms)}ms · ${(r.bytes / MB).toFixed(1)}MB · حافظه‌ی اضافه ${extraMb}MB`,
      );
      check("حافظه زیرِ ۱ گیگابایت می‌مانَد", !(extraMb > 1024), `${extraMb}MB`);
    }
  }
  sampler?.stop();

  console.log("\n── اصل P2 ──");
  check("صفر درخواستِ بیرونی", external.length === 0, `${external.length} درخواست`);
  await context.close();

  const broken = await openProbe({ breakAssets: true });
  await broken.page.evaluate(async () => {
    await window.__hbExport.usePersianBoard();
    await window.__hbExport.engineSvg().catch(() => undefined);
  });
  check(
    "کنترل: با داراییِ ۴۰۴ همان شمارنده esm.sh را می‌بیند",
    broken.external.some((url) => url.includes("esm.sh")),
    `${broken.external.length} درخواست`,
  );
  await broken.context.close();
} finally {
  await browser.close();
  await server.close();
}

console.log(failures === 0 ? "\n✔ سنجه‌ی خروجی کامل شد" : `\n✖ ${failures} انتظار برآورده نشد`);
process.exit(failures === 0 ? 0 : 1);
