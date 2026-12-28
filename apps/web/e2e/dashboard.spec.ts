import { expect, type Locator, type Page, test } from "@playwright/test";

import { readFixtures } from "./fixtures.ts";
import { loginAs } from "./panel-ui.ts";

/**
 * صفحه‌ی اول روی مرورگرِ واقعی: تصویرِ کارت از خودِ بورد، پاک‌شدنش با خروج، و جا شدنِ همه‌چیز در صفحه‌ی پهن و گوشی.
 *
 * زمانِ گرفتنِ تصویر، رنگِ یادداشت و انتخابِ قالب در تست‌های واحدند؛ این‌جا فقط چیزی که آن‌ها نمی‌بینند: موتور، انبارِ مرورگر و چیدمان.
 */

const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`) });
const saved = (page: Page) => expect(page.getByText("ذخیره شد")).toBeVisible({ timeout: 30_000 });
const strip = (page: Page) => page.getByRole("region", { name: "شروعِ بوردِ تازه" });
const cardOf = (page: Page, boardUrl: string) =>
  page
    .locator(".board-card")
    .filter({ has: page.locator(`a[href="${new URL(boardUrl).pathname}"]`) });

/** بازگشت از داخلِ خودِ بورد؛ `goto` صفحه را از نو می‌ساخت و پایانِ کارِ بورد را نشان نمی‌داد. */
async function backToBoards(page: Page): Promise<void> {
  await page.getByRole("link", { name: "بازگشت به داشبورد" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

/** چند پیکسلِ تصویرِ کارت به این رنگ نزدیک است. */
const pixelsNear = (card: Locator, color: [number, number, number]) =>
  card.locator("img").evaluate(async (el, [r, g, b]) => {
    const img = el as HTMLImageElement;
    await img.decode();
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [img.naturalWidth, img.naturalHeight];
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (Math.hypot(data[i]! - r!, data[i + 1]! - g!, data[i + 2]! - b!) < 24) count++;
    }
    return count;
  }, color);

/** تعدادِ تصویرهای انبارِ این مرورگر، بعد از گذاشتنِ `older` تصویرِ قدیمی در آن. */
const storedPreviews = (page: Page, older = 0) =>
  page.evaluate(
    (extra) =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open("hamboom-board-previews", 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const store = open.result.transaction("previews", "readwrite").objectStore("previews");
          for (let i = 0; i < extra; i++) store.put({ image: "data:,", savedAt: i }, `old/${i}`);
          const count = store.count();
          count.onsuccess = () => {
            open.result.close();
            resolve(count.result);
          };
        };
      }),
    older,
  );

test("کارت تصویرِ خودِ بورد را نشان می‌دهد، حتی اگر کاربر بلافاصله برگردد، و با «خروج» پاک می‌شود", async ({
  page,
}) => {
  await loginAs(page, readFixtures().plainPhone);

  // ── بوردِ خالی از نوار: هنوز تصویری نیست ──
  await strip(page)
    .getByRole("button", { name: /بوردِ خالی/ })
    .click();
  await expect(page).toHaveURL(/\/b\//);
  await saved(page);
  const boardUrl = page.url();
  await backToBoards(page);
  await expect(cardOf(page, boardUrl).locator(".board-note")).toBeVisible();
  await expect(cardOf(page, boardUrl).locator("img")).toHaveCount(0);

  // ── یک یادداشتِ زرد و بازگشتِ فوری: منتظرِ آرام‌شدنِ بورد نمی‌مانیم ──
  await cardOf(page, boardUrl).getByRole("link").click();
  await saved(page);
  await page.getByRole("button", { name: "استیکی", exact: true }).click();
  await page.mouse.click(700, 450);
  await backToBoards(page);
  const card = cardOf(page, boardUrl);
  await expect(card.locator("img")).toBeVisible();
  const yellow: [number, number, number] = [255, 249, 177];
  expect(await pixelsNear(card, yellow)).toBeGreaterThan(2_000);
  await shot(page, "cards");

  // ── در انبارِ مرورگر است، نه فقط در حافظه‌ی همین صفحه ──
  await page.reload();
  await expect(card.locator("img")).toBeVisible();
  expect(await storedPreviews(page)).toBe(1);

  // ── انبار بی‌پایان بزرگ نمی‌شود: قدیمی‌ها می‌روند، نه همین بورد ──
  expect(await storedPreviews(page, 230)).toBe(231);
  await card.getByRole("link").click();
  await saved(page);
  await backToBoards(page);
  await expect.poll(() => storedPreviews(page)).toBe(200);
  await page.reload();
  await expect(card.locator("img")).toBeVisible();

  await page.getByRole("button", { name: "خروج" }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(await storedPreviews(page)).toBe(0);
});

test("ترتیبِ بوردها از آخرین کار است: نگاه‌کردن جای بورد را عوض نمی‌کند، تغییرش می‌کند", async ({
  page,
}) => {
  await loginAs(page, readFixtures().plainPhone);
  const firstCard = page.locator(".board-card__open").first();
  const newBoard = async (): Promise<string> => {
    await strip(page)
      .getByRole("button", { name: /بوردِ خالی/ })
      .click();
    await expect(page).toHaveURL(/\/b\//);
    await saved(page);
    const path = new URL(page.url()).pathname;
    await backToBoards(page);
    await expect(firstCard).toHaveAttribute("href", path);
    return path;
  };
  const older = await newBoard();
  const newer = await newBoard();
  /** بوردِ قدیمی‌تر را باز می‌کند، شاید کاری رویش می‌کند، و برمی‌گردد تا فهرستِ **تازه‌ی** سرور برسد. */
  const visitOlder = async (work?: () => Promise<void>): Promise<void> => {
    await page.locator(`.board-card__open[href="${older}"]`).click();
    await saved(page);
    await work?.();
    const fresh = page.waitForResponse((r) => new URL(r.url()).pathname === "/boards" && r.ok());
    await backToBoards(page);
    await fresh;
  };

  await visitOlder();
  await expect(firstCard).toHaveAttribute("href", newer);

  await visitOlder(async () => {
    await page.getByRole("button", { name: "استیکی", exact: true }).click();
    await page.mouse.click(700, 450);
    // تا نشستنِ تغییر روی سرور؛ وگرنه این‌جا سرعتِ شبکه سنجیده می‌شد، نه ترتیب.
    await page.waitForTimeout(500);
    await saved(page);
  });
  await expect(firstCard).toHaveAttribute("href", older);
  await expect(firstCard).toContainText("آخرین تغییر: امروز");
});

test("صفحه‌ی پهن پُر می‌شود و در گوشی بوردها و قالب‌ها بی‌اسکرولِ افقی دیده می‌شوند", async ({
  page,
}) => {
  await loginAs(page, readFixtures().plainPhone);
  await expect(strip(page).getByRole("button", { name: /تخته‌ی کانبان/ })).toBeVisible();
  const grid = page.locator(".board-grid");
  await expect(grid).toBeVisible();
  const overflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );

  await page.setViewportSize({ width: 1920, height: 950 });
  expect((await grid.boundingBox())!.width).toBeGreaterThan(1_400);
  expect(await overflow()).toBe(0);
  await expect(page.getByRole("button", { name: "فضاها و فولدرها" })).toBeHidden();
  await expect(page.getByRole("button", { name: "تیمِ جدید" })).toBeVisible();
  await shot(page, "wide");

  await page.setViewportSize({ width: 375, height: 812 });
  expect(await overflow()).toBe(0);
  const first = (await page.locator(".board-card").first().boundingBox())!;
  expect(first.y + first.height, "اولین بورد پایین‌تر از صفحه‌ی گوشی است").toBeLessThan(700);
  await shot(page, "phone");

  // فضاها در گوشی پشتِ دکمه‌اند.
  const newTeam = page.getByRole("button", { name: "تیمِ جدید" });
  await expect(newTeam).toBeHidden();
  await page.getByRole("button", { name: "فضاها و فولدرها" }).click();
  await expect(newTeam).toBeVisible();
});
