import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

import { chromium, expect, test, type Browser, type Page } from "@playwright/test";

import { readFixtures } from "./fixtures.ts";
import { loginAs } from "./panel-ui.ts";

/**
 * خروجیِ بورد، از کلیکِ کاربر تا فایلی که یک برنامه‌ی دیگر بازش می‌کند — M7 فاز ۳.
 *
 * درستیِ جزئیاتِ هر قالب (جای متن، برشِ فریم، سقفِ اندازه) در `packages/canvas-core/e2e/export.spec.ts` سنجیده
 * می‌شود؛ اینجا فقط زنجیره‌ی محصول: باندل، تصویرِ آمده از انبارِ واقعی، دانلود، نقش و P2.
 */

const TITLE = "بوردِ آزمونِ پنل"; // عنوانی که `global-setup` می‌سازد
const TEXT = "برنامه\u200cی سه\u200cماهه";
/** صورتیِ یک‌دستی که هیچ‌جای دیگرِ رابط و بوم نیست. */
const PINK = "#ff00aa";
const FRAME = { x: 300, y: 150, width: 800, height: 600 };

test.describe.configure({ mode: "serial" });

async function openBoard(page: Page) {
  await page.goto(`/b/${readFixtures().targetBoardId}`);
  await expect(page.getByText("ذخیره شد")).toBeVisible({ timeout: 30_000 });
}

async function openExportPanel(page: Page) {
  await page.getByRole("button", { name: "گزینه‌های بورد" }).click();
  await page.getByRole("menuitem", { name: "خروجی…" }).click();
  return page.getByRole("dialog", { name: "خروجیِ بورد" });
}

/** پنلِ باز را می‌فرستد و فایلِ دانلودشده را از روی دیسک می‌خوانَد. */
async function download(page: Page) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "دانلود" }).click();
  const file = await pending;
  const path = test.info().outputPath(file.suggestedFilename());
  await file.saveAs(path);
  // بی‌هشدار بسته می‌شود ⇒ نه مقیاسی کم شده و نه تصویری جا مانده.
  await expect(page.getByRole("dialog", { name: "خروجیِ بورد" })).toBeHidden();
  return { name: file.suggestedFilename(), path, bytes: await readFile(path) };
}

/** تصویر را رمزگشای مرورگر باز می‌کند، در صفحه‌ای که کدِ ما در آن نیست. */
async function inspectImage(browser: Browser, bytes: Buffer) {
  const page = await browser.newPage();
  const result = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let [pink, ink] = [0, 0];
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b, a] = [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
      if (a === 255 && r > 240 && g < 15 && b > 150 && b < 190) pink++;
      else if (a === 255 && r < 110 && g < 110 && b < 110) ink++;
    }
    return { width: canvas.width, height: canvas.height, pink, ink };
  }, bytes.toString("base64"));
  await page.close();
  return result;
}

test("★★ صاحبِ بورد PNG، SVG و PDF را دانلود می‌کند و هر سه واقعاً باز می‌شوند", async ({
  page,
  browser,
}) => {
  const origins = new Set<string>();
  page.on("request", (request) => origins.add(new URL(request.url()).hostname));
  const scripts: Promise<string>[] = [];
  page.on("response", (response) => {
    if (response.url().endsWith(".js")) scripts.push(response.text().catch(() => ""));
  });
  // امضای فایلِ PDF فقط در کدِ خروجی هست، پس بودنش یعنی آن بخش (با فونتِ درون‌خطی‌اش) بار شده.
  const exportCodeLoaded = async () =>
    (await Promise.all(scripts)).some((code) => code.includes("%PDF-"));

  await loginAs(page, readFixtures().targetPhone);
  await openBoard(page);

  // ── محتوا، همان‌طور که کاربر می‌سازد: متن، تصویر، و فریمی دورِ هر دو ──
  await page.getByRole("button", { name: "متن", exact: true }).click();
  await page.mouse.click(800, 250); // راست‌به‌چپ: متن از همین نقطه به چپ می‌رود
  await expect(page.locator("textarea.excalidraw-wysiwyg")).toBeVisible();
  await page.keyboard.type(TEXT);
  await page.keyboard.press("Escape");

  const image = await page.evaluate((color) => {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [200, 120];
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 200, 120);
    return canvas.toDataURL("image/png").split(",")[1]!;
  }, PINK);
  const chooser = page.waitForEvent("filechooser");
  const committed = page.waitForResponse((r) => r.url().endsWith("/commit") && r.ok());
  await page.getByRole("button", { name: "تصویر", exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: "pink.png",
    mimeType: "image/png",
    buffer: Buffer.from(image, "base64"),
  });
  await committed;

  await page.getByRole("button", { name: "فریم", exact: true }).click();
  await page.mouse.move(FRAME.x, FRAME.y);
  await page.mouse.down();
  await page.mouse.move(FRAME.x + FRAME.width, FRAME.y + FRAME.height, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByText("ذخیره شد")).toBeVisible();

  // ── منوی صاحبِ بورد بلندترین منوست و همه‌اش باید بی‌اسکرول دیده شود ──
  await page.getByRole("button", { name: "گزینه‌های بورد" }).click();
  const menu = page.getByRole("menu");
  await page.screenshot({ path: test.info().outputPath("menu.png") });
  expect(await menu.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "بستنِ منو" }).click();

  // ── PNG با پیش‌فرض‌ها ──
  expect(await exportCodeLoaded(), "کدِ خروجی همراهِ خودِ بورد بار شده").toBe(false);
  await openExportPanel(page);
  const png = await download(page);
  expect(png.name).toBe(`${TITLE}.png`);
  expect(await exportCodeLoaded(), "نشانه‌ی این سنجه دیگر در کدِ خروجی نیست").toBe(true);
  const picture = await inspectImage(browser, png.bytes);
  expect(picture.width).toBeGreaterThan(FRAME.width * 2); // وضوحِ پیش‌فرض ۲× است
  expect(picture.pink).toBeGreaterThan(200 * 120 * 4 * 0.95);
  expect(picture.ink).toBeGreaterThan(200);

  // ── SVG: تنها، بی‌شبکه و بی‌CSSِ ما ──
  await openExportPanel(page);
  await page.getByRole("radio", { name: "SVG" }).check();
  const svg = await download(page);
  expect(svg.name).toBe(`${TITLE}.svg`);
  const offline = await browser.newContext({ offline: true });
  const alone = await offline.newPage();
  await alone.goto(pathToFileURL(svg.path).href);
  await expect(alone.locator("text", { hasText: TEXT })).toHaveCount(1);
  await expect
    .poll(() =>
      alone.evaluate(() =>
        [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family),
      ),
    )
    .toContain("Vazirmatn");
  const drawn = await inspectImage(browser, await alone.screenshot());
  expect(drawn.pink).toBeGreaterThan(200 * 120 * 0.95);
  await offline.close();

  // ── PDF: خواننده‌ی PDFِ خودِ Chromium (حالتِ headlessِ قدیمی ندارد، پس Chromiumِ کامل) ──
  await openExportPanel(page);
  await page.getByRole("radio", { name: "PDF" }).check();
  const pdf = await download(page);
  expect(pdf.name).toBe(`${TITLE}.pdf`);
  const full = await chromium.launch({ channel: "chromium" });
  try {
    const viewer = await full.newPage({ viewport: { width: 1280, height: 900 } });
    await viewer.goto(pathToFileURL(pdf.path).href);
    await expect
      .poll(async () => (await inspectImage(browser, await viewer.screenshot())).pink, {
        timeout: 15_000,
      })
      .toBeGreaterThan(2000);
    await viewer.screenshot({ path: test.info().outputPath("pdf-viewer.png") });
  } finally {
    await full.close();
  }

  // ── P2، با کنترلِ مثبت: همین شنونده یک میزبانِ بیرونی را واقعاً می‌بیند ──
  expect([...origins].filter((host) => host !== "127.0.0.1" && host !== "")).toEqual([]);
  // ⊕ منتظرِ پاسخ نمی‌مانَد: جست‌وجوی بی‌نتیجه‌ی DNS روی این ماشین ۲۲ ثانیه طول کشید.
  await page.evaluate(() => void fetch("https://control.invalid/").catch(() => null));
  await expect.poll(() => [...origins]).toContain("control.invalid");
});

test("★ بیننده هم خروجی می‌گیرد، و فقط همان فریمی را که انتخاب کرده", async ({ page, browser }) => {
  // staff روی هر بوردی `viewer` است (ADR-066).
  await loginAs(page, readFixtures().staffPhone);
  await openBoard(page);
  await expect(page.getByText("فقط‌خواندنی")).toBeVisible();

  await page.getByRole("button", { name: "گزینه‌های بورد" }).click();
  await expect(page.getByRole("menuitem", { name: "حذفِ بورد" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "خروجی…" }).click();
  await page.getByRole("combobox", { name: "محدوده" }).selectOption({ label: "فریم: Frame" });
  await page.getByRole("radio", { name: "۱×" }).check();
  await page.screenshot({ path: test.info().outputPath("panel.png") });
  const { width, height, pink, ink } = await inspectImage(browser, (await download(page)).bytes);

  expect(Math.abs(width - FRAME.width)).toBeLessThanOrEqual(2);
  expect(Math.abs(height - FRAME.height)).toBeLessThanOrEqual(2);
  expect(pink).toBeGreaterThan(200 * 120 * 0.95);
  expect(ink).toBeGreaterThan(50);
});
