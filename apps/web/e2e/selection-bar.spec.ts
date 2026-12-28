import { expect, type Page, test } from "@playwright/test";

import { readFixtures } from "./fixtures.ts";
import { fillLogin, loginAs } from "./panel-ui.ts";

/**
 * نوارِ بالای چیزِ انتخاب‌شده و منوی راست‌کلیک، با ماوس و انگشتِ واقعی. تست‌های واحد این‌ها را نمی‌بینند: جای نوار روی صفحه، چیدنِ نوشته با
 * موتورِ واقعی، حافظه‌ی کپی، راست‌کلیکِ خودِ موتور، و رسیدنِ تغییر به تبِ دیگر.
 */

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const bar = (page: Page) => page.getByRole("toolbar", { name: "ظاهرِ انتخاب" });
const menu = (page: Page) => page.getByRole("menu", { name: "گزینه‌های بوم" });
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
/** مستطیلی به عرضِ ۲۲۰ و ارتفاعِ ۱۲۰ که گوشه‌اش این‌جاست؛ موتور بعد از کشیدن خودش انتخابش می‌کند. */
async function drawBox(page: Page, x: number, y: number): Promise<void> {
  await button(page, "شکل و خط").click();
  await button(page, "مستطیل").click();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 220, y + 120, { steps: 5 });
  await page.mouse.up();
  await expect(bar(page)).toBeVisible();
}
/** یک دکمه‌ی نوار و بعد گزینه‌هایی از انتخابگرش. */
async function pick(page: Page, opener: string, ...choices: string[]): Promise<void> {
  await button(page, opener).click();
  for (const choice of choices) {
    // بورد تغییرهای نزدیک‌تر از ۱۴۰ms را یک ژست و یک Ctrl+Z می‌گیرد (`GESTURE_IDLE_MS`)؛ آدم به این تندی کلیک نمی‌کند.
    await page.waitForTimeout(200);
    await button(page, choice).click();
  }
  await page.keyboard.press("Escape");
}
/** آنچه نوار از چیزِ انتخاب‌شده می‌خوانَد، یعنی خودِ صحنه. */
async function expectPicked(page: Page, opener: string, ...choices: string[]): Promise<void> {
  await button(page, opener).click();
  for (const choice of choices) {
    await expect(button(page, choice)).toHaveAttribute("aria-pressed", "true");
  }
  await page.keyboard.press("Escape");
}
async function choose(page: Page, item: string): Promise<void> {
  await menu(page).getByRole("menuitem", { name: item, exact: false }).click();
  await expect(menu(page)).toBeHidden();
}
async function selectAll(page: Page): Promise<void> {
  await page.mouse.click(250, 700, { button: "right" });
  await choose(page, "انتخاب همه");
  await expect(bar(page)).toBeVisible();
}
/** وسطِ نوار روی این `x` و لبه‌ی پایینش ۲۸ پیکسل بالای این `top`. */
async function expectBarOver(page: Page, x: number, top: number): Promise<void> {
  await expect(async () => {
    const box = (await bar(page).boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - x)).toBeLessThan(3);
    expect(Math.abs(box.y + box.height - (top - 28))).toBeLessThan(3);
  }).toPass({ timeout: 5_000 });
}

test("رنگ، خط و نوشته از نوار: در تبِ دیگر و بعد از رفرش هست، و هر کار یک Ctrl+Z است", async ({
  page,
}) => {
  await newBoard(page);
  await drawBox(page, 300, 300);
  await expectBarOver(page, 410, 300);
  await expect(button(page, "اندازه‌ی نوشته")).toHaveCount(0);

  await page.mouse.dblclick(410, 360);
  await page.keyboard.type("سلام دنیا، این یک نوشته‌ی بلند است");
  await page.keyboard.press("Escape");
  await expectPicked(page, "اندازه‌ی نوشته", "۲۰");

  await pick(page, "رنگِ زمینه", "زرد");
  await pick(page, "خط", "آبی", "کلفت", "خط‌چین");
  await pick(page, "رنگِ نوشته", "قرمز");
  await pick(page, "اندازه‌ی نوشته", "۴۸");
  await shot(page, "1-styled");
  await saved(page);

  const other = await page.context().newPage();
  await other.goto(page.url());
  await saved(other);
  await selectAll(other);
  for (const [opener, ...choices] of [
    ["رنگِ زمینه", "زرد"],
    ["خط", "آبی", "کلفت", "خط‌چین"],
    ["رنگِ نوشته", "قرمز"],
    ["اندازه‌ی نوشته", "۴۸"],
  ] as const) {
    await expectPicked(other, opener, ...choices);
  }
  await shot(other, "2-other-tab");

  // بعد از کلیک روی نوار، کلید باید باز به بوم برسد.
  await page.keyboard.press("Control+z");
  await expectPicked(page, "اندازه‌ی نوشته", "۲۰");
  await expectPicked(page, "رنگِ نوشته", "قرمز");
  await page.keyboard.press("Control+z");
  await expectPicked(page, "رنگِ نوشته", "مشکی");
  await expectPicked(page, "خط", "آبی", "کلفت", "خط‌چین");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Control+z");
  await expectPicked(page, "خط", "مشکی", "متوسط", "ممتد");
  await expectPicked(page, "رنگِ زمینه", "زرد");
  await expectPicked(other, "خط", "مشکی", "متوسط", "ممتد");

  await saved(page);
  await page.reload();
  await saved(page);
  await selectAll(page);
  await expectPicked(page, "رنگِ زمینه", "زرد");
  await expectPicked(page, "اندازه‌ی نوشته", "۲۰");
});

test("راست‌کلیک: کپی و چسباندن در همان نقطه، گروه، قفل و حذف؛ مهمان فقط کپی دارد", async ({
  page,
  browser,
}) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await newBoard(page);
  await drawBox(page, 300, 300);
  await pick(page, "رنگِ زمینه", "زرد");

  await page.mouse.click(410, 360, { button: "right" });
  await expect(menu(page)).toBeVisible();
  await expect(page.locator(".context-menu")).toBeHidden(); // منوی انگلیسیِ خودِ موتور.
  await shot(page, "3-menu");
  await choose(page, "کپی");
  await page.mouse.click(900, 600, { button: "right" });
  await choose(page, "چسباندن");
  await expectBarOver(page, 900, 540);
  await expect(page.getByText(/مرورگر نگذاشت/)).toHaveCount(0);

  await page.mouse.click(900, 600, { button: "right" });
  await choose(page, "تکثیر");
  await expectBarOver(page, 910, 550);
  await page.keyboard.press("Delete");
  await expect(bar(page)).toHaveCount(0);

  await selectAll(page);
  await button(page, "گزینه‌های بیشتر").click();
  await choose(page, "گروه‌بندی");
  await page.mouse.click(250, 700);
  await expect(bar(page)).toHaveCount(0);
  await page.mouse.click(410, 360);
  await expectBarOver(page, 655, 300); // وسطِ هر دو: گروه با هم انتخاب می‌شود.
  await button(page, "گزینه‌های بیشتر").click();
  await choose(page, "باز کردن گروه");
  await page.mouse.click(250, 700);

  await page.mouse.click(410, 360, { button: "right" });
  await choose(page, "قفل");
  await expect(bar(page).getByRole("button")).toHaveCount(1);
  await page.mouse.click(250, 700);
  await page.mouse.click(410, 360, { button: "right" });
  await expect(menu(page).getByRole("menuitem")).toHaveText([/^کپی/, /^باز کردن قفل/]);
  await choose(page, "باز کردن قفل");
  await expectPicked(page, "رنگِ زمینه", "زرد");

  // ── مهمانی که فقط می‌بیند ──
  await page.mouse.click(900, 600);
  await page.keyboard.press("Delete");
  await expect(bar(page)).toHaveCount(0);
  await saved(page);
  await button(page, "اشتراک‌گذاری").click();
  const share = page.getByRole("dialog", { name: "اشتراک‌گذاری" });
  await share.getByRole("radio", { name: "هر کس لینک دارد، کامنت می‌گذارد" }).check();
  await share.getByRole("button", { name: "ذخیره‌ی دسترسی" }).click();
  const link = await share.getByRole("textbox", { name: "لینکِ بورد" }).inputValue();
  const guest = await (await browser.newContext({ viewport: page.viewportSize() })).newPage();
  await guest.goto(link);
  await fillLogin(guest, readFixtures().targetPhone);
  await expect(guest.getByText("فقط کامنت")).toBeVisible({ timeout: 20_000 });
  await saved(guest);
  // بورد فقط همین یک شکل را دارد و در بازشدنِ اول وسطِ جای خالیِ بوم می‌نشیند.
  await expect(async () => {
    await guest.mouse.click(666, 450, { button: "right" });
    await expect(menu(guest).getByRole("menuitem")).toHaveText([/^کپی/], { timeout: 500 });
  }).toPass({ timeout: 15_000 });
  await shot(guest, "4-guest");
  await guest.keyboard.press("Escape");
  await expect(bar(guest)).toHaveCount(0);
  await guest.mouse.click(200, 700, { button: "right" });
  await expect(menu(guest)).toHaveCount(0);
  await expect(guest.locator(".context-menu")).toBeHidden();
});

test("روی گوشی: نگه‌داشتنِ انگشت منو را باز می‌کند و هیچ دکمه‌ای زیرِ چیزِ دیگری نمی‌مانَد", async ({
  page,
  browser,
}) => {
  await newBoard(page);
  const context = await browser.newContext({
    storageState: await page.context().storageState(),
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
  });
  const phone = await context.newPage();
  await phone.goto(page.url());
  await saved(phone);
  await drawBox(phone, 50, 190);
  await phone.mouse.dblclick(160, 250);
  await phone.keyboard.type("سلام");
  await phone.keyboard.press("Escape");
  await pick(phone, "رنگِ زمینه", "زرد");

  for (const viewport of [
    { width: 375, height: 812 },
    { width: 812, height: 375 },
  ]) {
    await phone.setViewportSize(viewport);
    for (const [opener, first, last] of [
      ["رنگِ زمینه", "بی‌رنگ", "نارنجی"],
      ["خط", "مشکی", "نقطه‌چین"],
      ["رنگِ نوشته", "مشکی", "نارنجی"],
      ["اندازه‌ی نوشته", "۱۲", "۴۸"],
    ] as const) {
      await button(phone, opener).tap();
      await button(phone, first).click({ trial: true, timeout: 5_000 });
      await button(phone, last).click({ trial: true, timeout: 5_000 });
      await shot(phone, `5-${viewport.width}-${opener}`);
      await phone.keyboard.press("Escape");
    }
  }

  await phone.setViewportSize({ width: 375, height: 812 });
  await phone.touchscreen.tap(160, 650);
  await expect(bar(phone)).toHaveCount(0);
  const touch = await context.newCDPSession(phone);
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 80, y: 230 }],
  });
  await expect(menu(phone)).toBeVisible();
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  for (const item of await menu(phone).getByRole("menuitem").all()) {
    await item.click({ trial: true, timeout: 5_000 });
  }
  await shot(phone, "6-long-press");
  await menu(phone).getByRole("menuitem", { name: "حذف" }).tap();
  await expect(bar(phone)).toHaveCount(0);
});
