import { expect, test, type Page } from "@playwright/test";

import { readFixtures } from "./fixtures.ts";
import { loginAs, pickMoreTool } from "./panel-ui.ts";

/**
 * «بوردِ جدید» از قالب، و تکثیر — از کلیکِ کاربر تا چیزی که روی بوم می‌بیند (M7 فاز ۴).
 *
 * درستیِ محتوا تا آخرین فیلد، نشتِ متنِ حذف‌شده، مجوز و مسابقه‌ها در `pnpm boards:copy` است؛ این‌جا فقط چیزی که آن سنجه نمی‌بیند:
 * گالری روی باندل، نمای اولِ بورد، Ctrl+Z، و تصویری که بعد از حذفِ بوردِ مبدأ هنوز دیده می‌شود.
 */

/** صورتیِ یک‌دستی که هیچ قالب و هیچ بخشِ رابط ندارد. */
const PINK = "#ff00aa";

interface Ink {
  /** قابِ همه‌ی پیکسل‌های غیرسفیدِ صحنه، به پیکسلِ صفحه. */
  left: number;
  top: number;
  right: number;
  bottom: number;
  pink: number;
}

/** آنچه موتور واقعاً کشیده: بومِ `static`، بدونِ رابط و مکان‌نما. */
function ink(page: Page): Promise<Ink> {
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>("canvas.excalidraw__canvas.static")!;
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    const box = { left: Infinity, top: Infinity, right: -1, bottom: -1, pink: 0 };
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const i = (y * canvas.width + x) * 4;
        const [r, g, b, a] = [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
        if (a === 0 || (r > 250 && g > 250 && b > 250)) continue;
        if (r > 240 && g < 15 && b > 150 && b < 190) box.pink++;
        box.left = Math.min(box.left, x);
        box.right = Math.max(box.right, x);
        box.top = Math.min(box.top, y);
        box.bottom = Math.max(box.bottom, y);
      }
    }
    const rect = canvas.getBoundingClientRect();
    return {
      left: box.left + rect.left,
      right: box.right + rect.left,
      top: box.top + rect.top,
      bottom: box.bottom + rect.top,
      pink: box.pink,
    };
  });
}

/** صبر تا بورد همگام و کشیدنش تمام شود (فونت‌ها دیرتر از شکل‌ها می‌رسند). */
async function settled(page: Page): Promise<Ink> {
  await expect(page.getByText("ذخیره شد")).toBeVisible({ timeout: 30_000 });
  let last = "";
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(await ink(page));
        const same = now === last;
        last = now;
        return same;
      },
      { intervals: [400], timeout: 15_000 },
    )
    .toBe(true);
  return JSON.parse(last) as Ink;
}

test("از قالب بورد می‌سازد؛ تکثیرش تصویر را هم می‌بَرد، حتی وقتی بوردِ مبدأ حذف شده", async ({
  page,
}) => {
  const origins = new Set<string>();
  page.on("request", (request) => {
    // `blob:` و `data:` شبکه نیستند.
    if (/^(http|ws)/.test(request.url())) origins.add(new URL(request.url()).hostname);
  });
  await loginAs(page, readFixtures().targetPhone);

  // ── گالری ──
  const open = page.getByRole("button", { name: "بوردِ جدید" });
  const gallery = page.getByRole("dialog", { name: "بوردِ جدید" });
  await open.click();
  const choices = gallery.getByRole("listitem");
  await expect(choices).toHaveCount(11); // بوردِ خالی و ده قالب
  const images = gallery.locator("img");
  await expect(images).toHaveCount(10);
  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(600);
  }
  await gallery.getByRole("heading").scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("gallery.png") });

  // Esc می‌بندد، چیزی نمی‌سازد و فوکوس را به همان دکمه برمی‌گردانَد.
  await page.keyboard.press("Escape");
  await expect(gallery).toBeHidden();
  await expect(open).toBeFocused();
  await expect(page).toHaveURL(/\/dashboard/);

  // ── بورد از قالب، و نمای اولش ──
  await open.click();
  await gallery.getByRole("button", { name: /تخته‌ی کانبان/ }).click();
  await expect(page).toHaveURL(/\/b\//);
  const templateBoard = page.url();
  await expect(page.getByRole("button", { name: /تخته‌ی کانبان/ })).toBeVisible();
  const first = await settled(page);
  await page.screenshot({ path: test.info().outputPath("board.png") });

  const viewport = page.viewportSize()!;
  const toolbar = (await page.getByRole("toolbar", { name: "ابزارها" }).boundingBox())!;
  expect(first.right - first.left, "قالب نیمی از عرضِ صفحه را هم نگرفته").toBeGreaterThan(
    viewport.width / 2,
  );
  expect(first.left, "سمتِ چپِ قالب بیرون از دید است").toBeGreaterThan(0);
  expect(first.top, "خوشه‌ی بالا روی قالب افتاده").toBeGreaterThan(60);
  expect(first.bottom).toBeLessThan(viewport.height - 1);
  expect(first.right, "نوار ابزار روی قالب افتاده").toBeLessThan(toolbar.x);

  // قالب کارِ کاربر نیست، پس Ctrl+Z نباید آن را پاک کند.
  await page.mouse.click(first.left - 8, viewport.height / 2);
  await page.keyboard.press("Control+z");
  expect(await settled(page)).toEqual(first);

  // ── یک تصویر، تکثیر، و حذفِ مبدأ ──
  const base64 = await page.evaluate((color) => {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [200, 120];
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 200, 120);
    return canvas.toDataURL("image/png").split(",")[1]!;
  }, PINK);
  const chooser = page.waitForEvent("filechooser");
  const committed = page.waitForResponse((r) => r.url().endsWith("/commit") && r.ok());
  await pickMoreTool(page, "تصویر");
  await (
    await chooser
  ).setFiles({ name: "pink.png", mimeType: "image/png", buffer: Buffer.from(base64, "base64") });
  await committed;
  await expect.poll(async () => (await ink(page)).pink).toBeGreaterThan(1000);
  await settled(page);

  await page.goto("/dashboard");
  // قالب‌ها در نوارِ خودِ صفحه هم هستند؛ کارت یعنی بوردِ فهرست.
  const cards = page.locator(".board-card");
  const card = (title: string) => cards.filter({ has: page.getByText(title, { exact: true }) });
  await card("تخته‌ی کانبان").getByRole("button", { name: "گزینه‌های بورد" }).click();
  await page.getByRole("menuitem", { name: "تکثیر" }).click();
  const copy = cards
    .filter({ hasText: "تخته‌ی کانبان" })
    .filter({ hasNot: page.getByText("تخته‌ی کانبان", { exact: true }) });
  await expect(copy).toHaveCount(1);

  await card("تخته‌ی کانبان").getByRole("button", { name: "گزینه‌های بورد" }).click();
  await page.getByRole("menuitem", { name: /حذف|سطل/ }).click();
  await expect(card("تخته‌ی کانبان")).toHaveCount(0);

  await copy.getByRole("link").click();
  await expect(page).toHaveURL(/\/b\//);
  expect(page.url()).not.toBe(templateBoard);
  await settled(page);
  await expect.poll(async () => (await ink(page)).pink).toBeGreaterThan(1000);
  await page.screenshot({ path: test.info().outputPath("copy.png") });

  // P2: هیچ درخواستی بیرون از این ماشین.
  expect([...origins].sort()).toEqual(["127.0.0.1"]);
});
