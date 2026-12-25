import { expect, test, type Page } from "@playwright/test";

import { readFixtures } from "./fixtures.ts";
import { loginAs } from "./panel-ui.ts";

/**
 * تاریخچه‌ی نسخه با کلیکِ واقعی، روی باندل و با دو تبِ باز (M7 فاز ۵).
 *
 * درستیِ خودِ نسخه (فشرده‌سازی، متنِ حذف‌شده، مهلت، مجوز) در `pnpm boards:versions` است. این‌جا فقط آنچه آن سنجه نمی‌بیند: نسخه و بورد
 * روی **بوم**، رسیدنِ بازگردانی به تبِ دیگر، ماندنش بعد از رفرش، و دو راهِ برگشت: `Ctrl+Z` و نسخه‌ی «پیش از بازگردانی».
 */

/** نسخه یک تصویرِ صورتی است و کارِ بعد از آن یک استیکیِ زرد، پس رنگ می‌گوید بوم کدام را نشان می‌دهد. */
const PINK = "#ff00aa";
type Shown = "pink" | "yellow" | "both" | "empty";

/** چه چیزی واقعاً روی بومِ داخلِ `scope` کشیده شده. */
function shown(page: Page, scope: string): Promise<Shown> {
  return page.evaluate((selector) => {
    const canvas = document.querySelector<HTMLCanvasElement>(
      `${selector} canvas.excalidraw__canvas.static`,
    );
    if (!canvas) return "empty";
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    let [pink, yellow] = [0, 0];
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
      if (r > 240 && g < 15 && b > 150 && b < 190) pink++;
      else if (r > 250 && g > 244 && b > 170 && b < 185) yellow++;
    }
    return pink > 1000 ? (yellow > 1000 ? "both" : "pink") : yellow > 1000 ? "yellow" : "empty";
  }, scope);
}
const board = (page: Page) => expect.poll(() => shown(page, ".board-canvas"), { timeout: 15_000 });
const saved = (page: Page) => expect(page.getByText("ذخیره شد")).toBeVisible({ timeout: 30_000 });

const panel = (page: Page) => page.getByRole("dialog", { name: "تاریخچه‌ی بورد" });
async function openHistory(page: Page): Promise<void> {
  await page.getByRole("button", { name: "گزینه‌های بورد" }).click();
  await page.getByRole("menuitem", { name: "تاریخچه…" }).click();
  await expect(panel(page)).toBeVisible();
}
/** نسخه را باز می‌کند، صبر می‌کند تا روی بومِ خودش دیده شود، و بازمی‌گردانَدش. */
async function restore(page: Page, name: string, expected: Shown): Promise<void> {
  await panel(page)
    .getByRole("button", { name: new RegExp(name) })
    .first()
    .click();
  const preview = page.getByRole("dialog", { name });
  await expect(preview).toBeVisible();
  await expect.poll(() => shown(page, ".version-preview"), { timeout: 15_000 }).toBe(expected);
  await page.screenshot({ path: test.info().outputPath(`preview-${expected}.png`) });
  await preview.getByRole("button", { name: "بازگرداندنِ این نسخه" }).click();
  await expect(preview).toBeHidden();
  await expect(page.getByText("نسخه بازگردانده شد. با Ctrl+Z برمی‌گردد.")).toBeVisible();
}

test("نسخه‌ی نام‌دار، پیش‌نمایش، و بازگردانی در دو تب؛ با Ctrl+Z و با «پیش از بازگردانی» برمی‌گردد", async ({
  page,
  context,
  browser,
}) => {
  const origins = new Set<string>();
  context.on("request", (request) => {
    if (/^(http|ws)/.test(request.url())) origins.add(new URL(request.url()).hostname);
  });
  const { plainPhone, staffPhone } = readFixtures();
  await loginAs(page, plainPhone);
  await page.getByRole("button", { name: "بوردِ جدید" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /بوردِ خالی/ })
    .click();
  await expect(page).toHaveURL(/\/b\//);
  await saved(page);

  // ── یک تصویر، و نسخه‌ای از همین حال ──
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
  await page.getByRole("button", { name: "تصویر", exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: "pink.png", mimeType: "image/png", buffer: Buffer.from(base64, "base64") });
  await committed;
  await board(page).toBe("pink");
  await saved(page);

  await openHistory(page);
  await expect(panel(page).getByText(/هنوز نسخه‌ای نیست/)).toBeVisible();
  await page.getByRole("textbox", { name: "نامِ نسخه" }).fill("با تصویر");
  await page.getByRole("button", { name: "ثبتِ نسخه" }).click();
  await expect(panel(page).getByRole("listitem")).toHaveCount(1);
  await expect(panel(page).getByRole("listitem")).toContainText("با تصویر");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();

  // ── کارِ بعدی: تصویر می‌رود و استیکی می‌آید؛ تبِ دوم هم همین را می‌بیند ──
  const other = await context.newPage();
  await other.goto(page.url());
  await board(other).toBe("pink");
  await page.bringToFront();
  await page.getByRole("button", { name: "انتخاب", exact: true }).click();
  await page.mouse.click(700, 450);
  await page.keyboard.press("Delete");
  await board(page).toBe("empty");
  await page.getByRole("button", { name: "استیکی", exact: true }).click();
  await page.mouse.click(400, 300);
  await page.keyboard.press("Escape");
  await board(page).toBe("yellow");
  await board(other).toBe("yellow");
  await saved(page);

  // ── پیش‌نمایش بوردِ زنده را تکان نمی‌دهد، و کلیدِ ابزار از آن رد نمی‌شود ──
  await openHistory(page);
  await page.screenshot({ path: test.info().outputPath("history.png") });
  await panel(page)
    .getByRole("button", { name: /با تصویر/ })
    .click();
  const preview = page.getByRole("dialog", { name: "با تصویر" });
  await expect.poll(() => shown(page, ".version-preview")).toBe("pink");
  expect(await shown(page, ".board-canvas")).toBe("yellow");
  await page.keyboard.press("e");
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();
  await expect(page.getByRole("button", { name: "انتخاب", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await shown(other, ".board-canvas")).toBe("yellow");

  // ── بازگردانی: همین تب، تبِ دیگر، و مرورگری که هیچ نسخه‌ی محلی ندارد ──
  await restore(page, "با تصویر", "pink");
  await board(page).toBe("pink");
  await board(other).toBe("pink");
  await saved(page);
  await other.reload();
  await board(other).toBe("pink");

  const viewer = await (await browser.newContext()).newPage();
  await loginAs(viewer, staffPhone); // staff روی بوردِ دیگران فقط بیننده است
  await viewer.goto(page.url());
  await board(viewer).toBe("pink");
  await viewer.getByRole("button", { name: "گزینه‌های بورد" }).click();
  await expect(viewer.getByRole("menuitem", { name: "خروجی…" })).toBeVisible();
  await expect(viewer.getByRole("menuitem", { name: "تاریخچه…" })).toHaveCount(0);

  // ── یک Ctrl+Z، بدونِ هیچ کلیکی، فقط خودِ بازگردانی را برمی‌گردانَد ──
  await page.bringToFront();
  await page.keyboard.press("Control+z");
  await board(page).toBe("yellow");
  await board(other).toBe("yellow");
  await page.keyboard.press("Control+Shift+z");
  await board(page).toBe("pink");
  await saved(page);

  // ── و راهِ دوم: نسخه‌ای که پیش از بازگردانی خودش ساخته شد ──
  await openHistory(page);
  await restore(page, "پیش از بازگردانی", "yellow");
  await board(page).toBe("yellow");
  await board(other).toBe("yellow");
  await board(viewer).toBe("yellow");

  expect([...origins].sort()).toEqual(["127.0.0.1"]);
});
