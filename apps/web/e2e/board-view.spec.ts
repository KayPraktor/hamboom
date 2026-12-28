import { expect, type Locator, type Page, test } from "@playwright/test";

import { readFixtures } from "./fixtures.ts";
import { fillLogin, loginAs } from "./panel-ui.ts";

/**
 * آنچه بورد پیش از هر کاری نشان می‌دهد: شبکه‌ی پس‌زمینه، گوشه‌ی اشتراک‌گذاری و همکاران، و نامِ فارسیِ فریم. تست‌های واحد این‌ها را
 * نمی‌بینند: شبکه با خودِ بورد جابه‌جا شود، چیزها را به خانه‌هایش نچسباند، و دکمه‌ها در هیچ اندازه‌ای روی هم نیفتند.
 */

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const saved = (page: Page) => expect(page.getByText("ذخیره شد")).toBeVisible({ timeout: 30_000 });
const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`) });

async function newBoard(page: Page): Promise<void> {
  await loginAs(page, readFixtures().plainPhone);
  await button(page, "بوردِ جدید").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /بوردِ خالی/ })
    .click();
  await expect(page).toHaveURL(/\/b\//);
  await saved(page);
}
async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await page.mouse.move(...to, { steps: 4 });
  await page.mouse.up();
}
async function toggleGrid(page: Page): Promise<void> {
  await button(page, "گزینه‌های بورد").click();
  await page.getByRole("menuitemcheckbox", { name: "شبکه" }).click();
  await button(page, "بستنِ منو").click();
}

/** پیکسل‌های رنگیِ یک سطر از یک بوم، از چپ به راست. ۷ روی هیچ خطِ افقیِ شبکه نیست. */
const row = (page: Page, canvas: string, y = 7) =>
  page.evaluate(
    ([selector, line]) => {
      const canvas = document.querySelector<HTMLCanvasElement>(selector as string)!;
      const { data } = canvas.getContext("2d")!.getImageData(0, line as number, canvas.width, 1);
      return Array.from({ length: canvas.width }, (_, x) => x).filter((x) => data[x * 4 + 3]! > 0);
    },
    [canvas, y] as const,
  );
const gridColumns = (page: Page) => row(page, ".canvas-grid");
/** لبه‌ی چپِ تنها شکلِ بورد، از بومی که موتور کشیده. */
const shapeLeft = async (page: Page, y: number) =>
  (await row(page, ".board-canvas canvas.excalidraw__canvas.static", y))[0]!;

test("★ شبکه با بورد جابه‌جا می‌شود، چیزی را به خودش نمی‌چسباند، و خاموش‌کردنش یاد می‌ماند", async ({
  page,
}) => {
  await newBoard(page);
  expect((await gridColumns(page)).slice(0, 4)).toEqual([0, 20, 40, 60]);

  // میانبرِ شبکه‌ی خودِ موتور؛ اگر کار می‌کرد این شکل از ۵۰۰ شروع می‌شد، نه از ۵۰۷.
  await page.mouse.click(700, 600); // موتور کلید را فقط وقتی می‌گیرد که فوکوس روی بوم باشد
  await page.keyboard.press("Control+Quote");
  await button(page, "شکل و خط").click();
  await button(page, "مستطیل").click();
  await drag(page, [507, 253], [693, 411]);
  await saved(page);
  const left = await shapeLeft(page, 330);
  expect(Math.abs(left - 507)).toBeLessThanOrEqual(2);
  await shot(page, "1-grid");

  // جابه‌جاییِ نما: خط‌ها همان‌قدر می‌روند که شکل می‌رود.
  await page.mouse.move(900, 600);
  await page.mouse.wheel(-33, 0);
  await expect.poll(() => shapeLeft(page, 330)).toBe(left + 33);
  expect((await gridColumns(page)).slice(0, 3)).toEqual([13, 33, 53]);

  await toggleGrid(page);
  await expect.poll(() => gridColumns(page)).toEqual([]);
  await page.reload();
  await saved(page);
  expect(await gridColumns(page)).toEqual([]);

  // زمینه در حالتِ تاریک هم سفید است، با شبکه و بی‌شبکه.
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator(".canvas-grid")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await toggleGrid(page);
  await expect.poll(async () => (await gridColumns(page)).length).toBeGreaterThan(50);
  await shot(page, "2-dark");
});

test("★ فریمِ بی‌نام «فریم» است، برای همکار هم، و با یک واگرد می‌رود", async ({ page }) => {
  await newBoard(page);
  const other = await page.context().newPage();
  await other.goto(page.url());
  await saved(other);
  await page.bringToFront();

  const names = (tab: Page) => tab.locator(".board-canvas [id*='-frame-name-']");
  await button(page, "فریم").click();
  await drag(page, [500, 250], [900, 600]);
  await expect(names(page)).toHaveText(["فریم"]);
  await expect(names(other)).toHaveText(["فریم"]);
  await shot(page, "3-frame");

  // نامِ دلخواه می‌ماند، و پاک‌کردنش به نامِ فارسی برمی‌گرداند نه به «Frame».
  const rename = async (name: string): Promise<void> => {
    await names(page).dblclick();
    await names(page).getByRole("textbox").fill(name);
    await page.keyboard.press("Enter");
  };
  await rename("ایده‌ها");
  await expect(names(other)).toHaveText(["ایده‌ها"]);
  await rename("");
  await expect(names(page)).toHaveText(["فریم"]);
  await expect(names(other)).toHaveText(["فریم"]);
  await saved(page);
  await page.reload();
  await expect(names(page)).toHaveText(["فریم"], { timeout: 30_000 });

  await saved(page);
  await button(page, "فریم").click();
  await drag(page, [200, 650], [400, 800]);
  await expect(names(page)).toHaveCount(2);
  await page.waitForTimeout(300);
  await page.keyboard.press("Control+z");
  await expect(names(page)).toHaveCount(1);
  await expect(names(other)).toHaveCount(1);
});

test("★ عوض‌کردنِ نامِ فریم با هر راهی تمام شود، بورد بعدش با کشیدن کار می‌کند", async ({
  page,
}) => {
  await newBoard(page);
  const name = page.locator(".board-canvas [id*='-frame-name-']");
  const box = name.getByRole("textbox");
  await button(page, "فریم").click();
  await drag(page, [400, 250], [800, 600]);
  await expect(name).toHaveText("فریم");

  const left = () => name.evaluate((label) => parseFloat(label.style.left));
  const ends: [string, () => Promise<void>][] = [
    ["Escape", () => page.keyboard.press("Escape")],
    ["Enter", () => page.keyboard.press("Enter")],
    ["کلیکِ بیرون", () => page.mouse.click(1150, 760)],
  ];
  for (const [index, [way, end]] of ends.entries()) {
    await name.dblclick();
    await box.fill(way);
    await end();
    await expect(box, way).toHaveCount(0);
    await expect(name).toHaveText(way);
    // از لبه‌ی پایینش کشیده می‌شود؛ هر بار ۳۰ پیکسل به راست، پس عمودی جابه‌جا نمی‌شود.
    const from = 400 + index * 30;
    expect(await left()).toBe(from);
    await page.mouse.click(1150, 760);
    await drag(page, [from + 200, 600], [from + 230, 600]);
    await expect.poll(left, { message: way }).toBe(from + 30);
  }

  // بعد از Escape فوکوس روی بوم است: همان فریم با کلید پاک می‌شود، بی هیچ کلیکِ دیگری.
  await name.dblclick();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Delete");
  await expect(name).toHaveCount(0);
});

test("★ گوشه‌ی اشتراک‌گذاری در هیچ اندازه‌ای با نامِ بورد و همکاران روی هم نمی‌افتد", async ({
  page,
  browser,
}) => {
  await newBoard(page);
  await button(page, "بورد بدون عنوان").click();
  await page.getByLabel("نامِ بورد").fill("برنامه‌ریزیِ فصلِ آینده با همه‌ی تیم‌ها و مهمان‌ها");
  await page.keyboard.press("Enter");

  // مهمانی که فقط می‌بیند: دکمه‌ی اشتراک‌گذاری ندارد، ولی همکاران را می‌بیند.
  await button(page, "اشتراک‌گذاری").click();
  const share = page.getByRole("dialog", { name: "اشتراک‌گذاری" });
  await share.getByRole("radio", { name: "هر کس لینک دارد، می‌بیند" }).check();
  await share.getByRole("button", { name: "ذخیره‌ی دسترسی" }).click();
  const link = await share.getByRole("textbox", { name: "لینکِ بورد" }).inputValue();
  await page.keyboard.press("Escape");
  const context = await browser.newContext({ viewport: page.viewportSize(), locale: "fa-IR" });
  const guest = await context.newPage();
  await guest.goto(link);
  await fillLogin(guest, readFixtures().targetPhone);
  await expect(guest.getByText("فقط‌خواندنی")).toBeVisible({ timeout: 20_000 });
  await expect(button(guest, "اشتراک‌گذاری")).toHaveCount(0);

  const boxOf = async (part: Locator) => (await part.boundingBox())!;
  for (const [width, height] of [
    [1400, 900],
    [768, 1024],
    [812, 375],
    [375, 812],
  ] as const) {
    for (const tab of [page, guest]) {
      await tab.setViewportSize({ width, height });
      const parts = [tab.locator(".board-chrome"), tab.locator(".board-peers")];
      if (tab === page) parts.push(button(page, "اشتراک‌گذاری"));
      await expect(parts[1]!).toBeVisible();
      const boxes = await Promise.all(parts.map(boxOf));
      for (const [index, box] of boxes.entries()) {
        expect(box.x, `${width}: ${index}`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${width}: ${index}`).toBeLessThanOrEqual(width);
        for (const next of boxes.slice(index + 1)) {
          const apart =
            box.x + box.width <= next.x ||
            next.x + next.width <= box.x ||
            box.y + box.height <= next.y ||
            next.y + next.height <= box.y;
          expect(apart, `${width}×${height}: ${JSON.stringify([box, next])}`).toBe(true);
        }
      }
      await shot(tab, `4-${tab === page ? "owner" : "guest"}-${width}`);
    }

    await button(page, "اشتراک‌گذاری").click();
    await expect(share.getByRole("radio").first()).toBeVisible();
    const panel = await boxOf(share);
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(width);
    expect(panel.y + panel.height).toBeLessThanOrEqual(height);
    await shot(page, `5-share-${width}`);
    await page.keyboard.press("Escape");
    await expect(share).toBeHidden();
  }
});
