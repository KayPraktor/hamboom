import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { chromium, expect, test, type Browser, type Page } from "@playwright/test";

import type { ExportProbeApi } from "../dev/ExportProbe";
import { gotoDemo } from "./helpers";

/**
 * خروجیِ بورد — M7 فازِ ۳. هر فایل واقعاً ساخته، روی دیسک نوشته و با یک خواننده‌ی دیگر باز می‌شود.
 *
 * jsdom نه پیکسل دارد نه فونت، پس هیچ‌کدامِ این ادعاها در تستِ واحد معنا ندارند.
 */

/** حاشیه‌ای که موتور دورِ خروجی می‌گذارد. */
const PADDING = 10;

declare global {
  interface Window {
    __hbExport: ExportProbeApi;
  }
}

type RunOptions = Parameters<ExportProbeApi["run"]>[0];

async function openBench(page: Page) {
  await gotoDemo(page, "#export");
  await page.waitForFunction(() => Boolean(window.__hbExport), null, { timeout: 5_000 });
  return page.evaluate(() => window.__hbExport.usePersianBoard());
}

async function run(page: Page, options: RunOptions) {
  const { base64, ...rest } = await page.evaluate((o) => window.__hbExport.run(o), options);
  return { ...rest, bytes: Buffer.from(base64, "base64") };
}

/** تصویر را مرورگر باز می‌کند، نه کدِ ما. */
async function inspectImage(page: Page, bytes: Buffer, mime = "image/png") {
  return page.evaluate(
    async ({ base64, mime }) => {
      const image = new Image();
      image.src = `data:${mime};base64,${base64}`;
      await image.decode();
      // فونتِ `data:` داخلِ یک SVG ناهمگام بار می‌شود و `decode` تضمینش نمی‌کند.
      if (mime === "image/svg+xml") await new Promise((r) => setTimeout(r, 300));
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let pink = 0;
      let blue = 0;
      let transparent = 0;
      const ink: number[] = [];
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b, a] = [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
        if (a === 0) transparent++;
        else if (r > 240 && g < 15 && b > 150 && b < 190) pink++;
        else if (r < 15 && g < 15 && b > 240) blue++;
        else if (r < 110 && g < 110 && b < 110) ink.push(i / 4);
      }
      return { width: canvas.width, height: canvas.height, pink, blue, transparent, ink };
    },
    { base64: bytes.toString("base64"), mime },
  );
}

/** SVG به‌تنهایی، بی‌شبکه و بی‌CSSِ ما؛ فونتِ **واقعیِ** هر خط را خودِ مرورگر می‌گوید. */
async function inspectSvg(browser: Browser, file: string) {
  const context = await browser.newContext({ offline: true });
  const page = await context.newPage();
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const session = await context.newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument", { depth: -1 });
  const { nodeIds } = await session.send("DOM.querySelectorAll", {
    nodeId: root.nodeId,
    selector: "text",
  });
  const rects = await page.evaluate(() => {
    const svg = document.querySelector("svg")!;
    const base = svg.getBoundingClientRect();
    const scale = svg.viewBox.baseVal.width / base.width;
    return [...document.querySelectorAll("text")].map((node) => ({
      text: node.textContent ?? "",
      left: (node.getBoundingClientRect().left - base.left) * scale,
    }));
  });
  const lines: { text: string; left: number; fonts: string[] }[] = [];
  for (const [index, nodeId] of nodeIds.entries()) {
    const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
    lines.push({
      ...rects[index]!,
      fonts: fonts.map((f) => `${f.familyName}${f.isCustomFont ? " (داخلِ فایل)" : ""}`),
    });
  }
  await context.close();
  return lines;
}

async function save(name: string, bytes: Buffer | string): Promise<string> {
  const dir = join(test.info().config.rootDir, "..", "dist", "export-e2e");
  await mkdir(dir, { recursive: true });
  const file = join(dir, name);
  await writeFile(file, bytes);
  return file;
}

/** بیشترین جابه‌جاییِ افقیِ متن‌های آزاد نسبت به جایی که روی بوم هستند. */
async function largestShift(page: Page, lines: { text: string; left: number }[]) {
  const boxes = await page.evaluate(() => window.__hbExport.textBoxes());
  expect(boxes.length).toBeGreaterThan(3);
  return Math.max(
    ...boxes.map((box) => {
      const line = lines.find((l) => l.text === box.text)!;
      return Math.abs(line.left - (box.left + PADDING));
    }),
  );
}

test("PNG: اندازه‌ی درست، تصویرِ داخلِ بورد، و متنِ کشیده‌شده", async ({ page }) => {
  await openBench(page);
  const one = await run(page, { format: "png", scale: 1 });
  const two = await run(page, { format: "png", scale: 2 });
  await save("board.png", one.bytes);
  expect(one).toMatchObject({ type: "image/png", scale: 1, missingImages: 0 });

  const [a, b] = [await inspectImage(page, one.bytes), await inspectImage(page, two.bytes)];
  expect(a.width).toBeGreaterThan(1100); // شکلِ آبی تا ۱۱۰۰ می‌رود
  expect(Math.abs(b.width - a.width * 2)).toBeLessThanOrEqual(2);
  expect(Math.abs(b.height - a.height * 2)).toBeLessThanOrEqual(2);
  expect(a.pink).toBeGreaterThan(200 * 100 * 0.95);
  expect(a.ink.length).toBeGreaterThan(1000);
  expect(a.transparent).toBe(0);
});

test("پس‌زمینه‌ی شفاف واقعاً شفاف است و محتوا را نگه می‌دارد", async ({ page }) => {
  await openBench(page);
  const { bytes } = await run(page, { format: "png", scale: 1, transparent: true });
  const image = await inspectImage(page, bytes);
  expect(image.transparent).toBeGreaterThan(image.width * image.height * 0.3);
  expect(image.pink).toBeGreaterThan(200 * 100 * 0.95);
});

test("انتخاب: فقط استیکی و متنِ داخلش", async ({ page }) => {
  const [sticky] = await openBench(page);
  const { bytes } = await run(page, {
    format: "png",
    scale: 1,
    scope: { kind: "selection", ids: [sticky!.id] },
  });
  const image = await inspectImage(page, bytes);
  expect([image.width, image.height]).toEqual([240, 240]); // ۲۲۰ + دو طرف ۱۰
  expect([image.pink, image.blue]).toEqual([0, 0]);
  expect(image.ink.length).toBeGreaterThan(50); // متنِ مقید جا نمانده
});

test("فریم: دقیقاً به اندازه‌ی خودش و بریده روی لبه‌اش", async ({ page }) => {
  const elements = await openBench(page);
  const frame = elements.find((element) => element.name === "قابِ اول")!;
  const scope = { kind: "frame", id: frame.id } as const;
  const png = await inspectImage(page, (await run(page, { format: "png", scale: 1, scope })).bytes);
  expect([png.width, png.height]).toEqual([300, 200]);
  expect(png.pink).toBe(0);
  // شکلِ آبی از ۹۰۰ تا ۱۱۰۰ است و فریم تا ۱۰۰۰: نیمه‌ی چپش می‌مانَد.
  expect(png.blue).toBeGreaterThan(100 * 100 * 0.8);

  const svg = await run(page, { format: "svg", scope });
  const drawn = await inspectImage(page, svg.bytes, "image/svg+xml");
  expect([drawn.width, drawn.height]).toEqual([300, 200]);
});

test("★ SVG: فارسی با Vazirmatnِ داخلِ فایل، هر متن سرِ جای خودش، بی‌هیچ نشانیِ بیرونی", async ({
  page,
  browser,
}) => {
  await openBench(page);
  const { bytes, type } = await run(page, { format: "svg" });
  expect(type).toBe("image/svg+xml");
  const svg = bytes.toString("utf8");
  expect(svg).toContain("data:image/png;base64,");
  expect(svg.match(/https?:\/\/(?!www\.w3\.org)[^"'\s)]+/g)).toBeNull();

  const lines = await inspectSvg(browser, await save("board.svg", svg));
  const persian = lines.filter((line) => /[\u0600-\u06ff]/.test(line.text));
  expect(persian.length).toBeGreaterThanOrEqual(6);
  for (const line of persian) {
    expect(line.fonts.some((f) => f.includes("Vazirmatn") && f.includes("داخلِ فایل"))).toBe(true);
    // نه فونتِ سیستم، حتی برای یک نویسه (نیم‌فاصله، پرانتز، علامتِ سوال).
    expect(line.fonts.filter((f) => !f.includes("داخلِ فایل"))).toEqual([]);
  }
  expect(lines.map((line) => line.text)).toContain("قابِ اول");
  expect(await largestShift(page, lines)).toBeLessThanOrEqual(3);

  // کنترل: همین سنجه SVGِ خامِ موتور را رد می‌کند.
  const raw = await page.evaluate(() => window.__hbExport.engineSvg());
  const rawLines = await inspectSvg(browser, await save("engine.svg", raw));
  expect(await largestShift(page, rawLines)).toBeGreaterThan(50);
  expect(rawLines.flatMap((l) => l.fonts).some((f) => /Vazirmatn/.test(f))).toBe(false);
});

test("SVG و PNG یک تصویرند", async ({ page }) => {
  await openBench(page);
  const png = await inspectImage(page, (await run(page, { format: "png", scale: 1 })).bytes);
  const svg = await inspectImage(page, (await run(page, { format: "svg" })).bytes, "image/svg+xml");
  const [a, b] = [new Set(png.ink), new Set(svg.ink)];
  const different = [...a].filter((i) => !b.has(i)).length + [...b].filter((i) => !a.has(i)).length;
  expect(Math.abs(svg.width - png.width)).toBeLessThanOrEqual(1);
  expect(different / Math.max(a.size, b.size)).toBeLessThan(0.05);
});

test("★ PDF را خواننده‌ی PDFِ خودِ Chromium باز می‌کند و بورد در آن دیده می‌شود", async ({
  page,
}) => {
  await openBench(page);
  const { bytes, type } = await run(page, { format: "pdf", scale: 1, title: "بوردِ تیم" });
  expect(type).toBe("application/pdf");
  const file = await save("board.pdf", bytes);

  // حالتِ headlessِ قدیمی خواننده‌ی PDF ندارد؛ Chromiumِ کامل دارد (PDFium).
  const full = await chromium.launch({ channel: "chromium" });
  try {
    const viewer = await full.newPage({ viewport: { width: 1280, height: 900 } });
    await viewer.goto(pathToFileURL(file).href);
    await expect
      .poll(async () => (await inspectImage(page, await viewer.screenshot())).pink, {
        timeout: 15_000,
      })
      .toBeGreaterThan(2000);
    await save("board-pdf.png", await viewer.screenshot());
  } finally {
    await full.close();
  }
});

test("★ بومی که مرورگر بی‌صدا خالی تحویل می‌دهد، با مقیاسِ کمتر دوباره ساخته می‌شود", async ({
  page,
}) => {
  await openBench(page);
  const { width, height } = await inspectImage(
    page,
    (await run(page, { format: "png", scale: 1 })).bytes,
  );
  // کمی بالاتر از ۲۶۸ مگاپیکسلی که Chromium می‌پذیرد؛ تلاشِ دوم می‌شود ~۱۱۰.
  const scale = Math.sqrt(275_000_000 / (width * height));
  // کنترل: بدونِ نگهبان همین اندازه واقعاً خالی است، وگرنه ادعای بعدی چیزی ثابت نمی‌کند.
  expect(await page.evaluate((s) => window.__hbExport.engineCanvasIsPainted(s), scale)).toBe(false);

  // ★ هر دو قالب لازم‌اند: برای PNG خودِ Chromium `null` می‌دهد، ولی PDF پیکسل‌ها را می‌خوانَد و بی‌خطا یک
  //   صفحه‌ی سیاه می‌ساخت.
  for (const format of ["png", "pdf"] as const) {
    const result = await page.evaluate((o) => window.__hbExport.measure(o), {
      format,
      scale,
      maxPixels: Number.POSITIVE_INFINITY,
    });
    expect(result.scale, format).toBeLessThan(scale);
    expect(result.scale, format).toBeGreaterThan(scale / 2);
    // یک تصویرِ یک‌دست خالی در این اندازه به چند ده کیلوبایت فشرده می‌شود.
    expect(result.bytes, format).toBeGreaterThan(500_000);
  }
});

test("تصویری که هنوز بار نشده شمرده می‌شود، نه اینکه بی‌صدا جا بماند", async ({ page }) => {
  await openBench(page);
  await page.evaluate(() => window.__hbExport.forgetFiles());
  expect((await run(page, { format: "png", scale: 1 })).missingImages).toBe(1);
});
