import { expect, type Page, test } from "@playwright/test";

import { readFixtures } from "./fixtures.ts";
import { loginAs } from "./panel-ui.ts";

/**
 * شکل‌ها و قلم با موتورِ واقعی. تست‌های واحد این‌ها را نمی‌بینند: شکلی که هم‌بوم می‌کشد کنارِ شکلِ خودِ موتور همان‌طور انتخاب، پُر، بزرگ و
 * جابه‌جا شود، به تبِ دیگر برسد و بعد از رفرش بماند؛ نوشته‌ی داخلش؛ و استروکی که با رهاکردنِ قلم همان بماند که کاربر کشید.
 */

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const bar = (page: Page) => page.getByRole("toolbar", { name: "ظاهرِ انتخاب" });
const editor = (page: Page) => page.locator("textarea.excalidraw-wysiwyg");
const saved = (page: Page) => expect(page.getByText("ذخیره شد")).toBeVisible({ timeout: 30_000 });
const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`) });
/** بورد تغییرهای نزدیک‌تر از ۱۴۰ms را یک ژست می‌گیرد (`GESTURE_IDLE_MS`)؛ آدم به این تندی کار نمی‌کند. */
const pause = (page: Page) => page.waitForTimeout(200);

type Point = [number, number];
/** جعبه‌ی یک شکل روی صفحه: گوشه، پهنا و بلندی. */
type Box = [x: number, y: number, width: number, height: number];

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
async function drag(page: Page, from: Point, to: Point): Promise<void> {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await page.mouse.move(...to, { steps: 4 });
  await page.mouse.up();
}
async function drawShape(page: Page, name: string, [x, y, width, height]: Box): Promise<void> {
  await button(page, "شکل و خط").click();
  await button(page, name).click();
  await drag(page, [x, y], [x + width, y + height]);
  await expect(bar(page)).toBeVisible();
  await pause(page);
}
async function pick(page: Page, opener: string, ...choices: string[]): Promise<void> {
  await button(page, opener).click();
  for (const choice of choices) {
    await pause(page);
    await button(page, choice).click();
  }
  await page.keyboard.press("Escape");
}
async function expectPicked(page: Page, opener: string, ...choices: string[]): Promise<void> {
  await button(page, opener).click();
  for (const choice of choices) {
    await expect(button(page, choice)).toHaveAttribute("aria-pressed", "true");
  }
  await page.keyboard.press("Escape");
}
/** کلیک روی جای خالی، تا دستگیره‌های انتخاب در عکس نباشند. */
async function deselect(page: Page): Promise<void> {
  await page.mouse.click(700, 830);
  await expect(bar(page)).toHaveCount(0);
}
/** مرزِ چیزی که در این تکه از صفحه کشیده شده (مختصاتِ صفحه)؛ `null` یعنی خالی است. */
async function ink(page: Page, [x, y, width, height]: Box): Promise<Box | null> {
  const png = await page.screenshot({ clip: { x, y, width, height } });
  const found = await page.evaluate(async (base64) => {
    const image = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${base64}`)).blob(),
    );
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];
    for (let at = 0; at < data.length; at += 4) {
      // زمینه‌ی بوم سفید است؛ لبه‌های محوِ خط حساب نمی‌شوند.
      if (Math.min(data[at]!, data[at + 1]!, data[at + 2]!) > 160) continue;
      const [column, row] = [(at / 4) % image.width, Math.floor(at / 4 / image.width)];
      left = Math.min(left, column);
      right = Math.max(right, column);
      top = Math.min(top, row);
      bottom = Math.max(bottom, row);
    }
    return right < 0 ? null : [left, top, right - left + 1, bottom - top + 1];
  }, png.toString("base64"));
  return found && [x + found[0]!, y + found[1]!, found[2]!, found[3]!];
}
/** مرزِ کشیده‌شده با این جعبه یکی است، با دو پیکسل جا برای ضخامتِ خط. */
async function expectInk(page: Page, around: Box, expected: Box, slack = 2): Promise<void> {
  await expect(async () => {
    const found = await ink(page, around);
    expect(found).not.toBeNull();
    const edges = ([x, y, width, height]: Box) => [x, y, x + width, y + height];
    edges(found!).forEach((edge, at) => {
      expect(Math.abs(edge - edges(expected)[at]!)).toBeLessThanOrEqual(slack);
    });
  }).toPass({ timeout: 5_000 });
}

test("شکل‌های تازه: خطِ صاف، رنگ، اندازه، تبِ دیگر و Ctrl+Z، مثلِ شکل‌های خودِ موتور", async ({
  page,
}) => {
  await newBoard(page);
  const shapes: [string, Box][] = [
    ["مثلث", [140, 140, 200, 160]],
    ["متوازی‌الاضلاع", [420, 140, 200, 160]],
    ["شش‌ضلعی", [700, 140, 200, 160]],
    ["ستاره", [980, 140, 200, 160]],
    ["مستطیلِ گوشه‌تیز", [140, 420, 200, 160]],
    ["مستطیل", [420, 420, 200, 160]],
  ];
  for (const [name, box] of shapes) await drawShape(page, name, box);
  await deselect(page);
  await shot(page, "1-shapes");
  // همه دقیقاً تا جایی که ماوس رفت کشیده شده‌اند.
  for (const [, box] of shapes) {
    const [x, y, width, height] = box;
    await expectInk(page, [x - 30, y - 30, width + 60, height + 60], box);
  }
  // ضلع‌های افقیِ چهار شکل: خطِ صاف به بلندیِ ضخامتِ خودش است؛ خطِ دست‌کشیده موج دارد و دو بار کشیده می‌شود.
  const sides: Point[] = [
    [180, 300],
    [470, 140],
    [450, 300],
    [760, 140],
    [760, 300],
    [180, 420],
  ];
  for (const [x, y] of sides) {
    const [, , , height] = (await ink(page, [x, y - 15, 80, 30]))!;
    expect(height).toBeLessThanOrEqual(2);
  }
  expect(await ink(page, [138, 418, 8, 8])).not.toBeNull(); // گوشه‌ی تیز
  expect(await ink(page, [418, 418, 8, 8])).toBeNull(); // گوشه‌ی گرد

  // ── رنگ و خط از نوار، و اندازه با گوشه‌ی کادر ──
  await page.mouse.click(800, 140);
  await expect(bar(page)).toBeVisible();
  await pick(page, "رنگِ زمینه", "زرد");
  await pick(page, "خط", "آبی", "کلفت");
  await pause(page);
  await drag(page, [911, 311], [951, 361]);
  await deselect(page);
  const place: Box = [670, 110, 305, 270];
  const [left, top, width, height] = (await ink(page, place))!;
  expect(Math.max(Math.abs(left - 700), Math.abs(top - 140))).toBeLessThan(4); // گوشه‌ی روبه‌رو سرِ جایش است.
  expect(Math.min(width - 230, height - 200)).toBeGreaterThan(0);
  await shot(page, "2-styled");
  // شکلِ پُر از وسط هم گرفته می‌شود.
  await pause(page);
  await drag(page, [820, 245], [820, 505]);
  await expect(bar(page)).toBeVisible();
  await deselect(page);
  // بورد هنگامِ جابه‌جایی به خطِ شکل‌های دیگر می‌چسبد، تا ۸ پیکسل.
  await expectInk(page, [670, 370, 305, 270], [left, top + 260, width, height], 8);
  await saved(page);

  const other = await page.context().newPage();
  await other.goto(page.url());
  await saved(other);
  await other.mouse.click(700, 830);
  await other.keyboard.press("Control+a");
  await expect(bar(other)).toBeVisible();
  await shot(other, "3-other-tab");
  await other.close();

  await page.keyboard.press("Control+z");
  await expectInk(page, place, [left, top, width, height]);
  await page.keyboard.press("Control+z");
  await expectInk(page, place, [700, 140, 200, 160]);
  await saved(page);

  // ── میان‌برِ ابزارِ دیگر، وقتی مثلث در دست است ──
  await button(page, "شکل و خط").click();
  await button(page, "مثلث").click();
  // کلیدهای خودِ موتور فقط وقتی به آن می‌رسند که فوکوس روی بوم باشد، مثلاً بعد از جابه‌جاکردنِ نما.
  await page.locator(".excalidraw-container").focus();
  await page.keyboard.press("o");
  await drag(page, [980, 420], [1180, 580]);
  await deselect(page);
  await expectInk(page, [950, 390, 260, 220], [980, 420, 200, 160]);
  expect(await ink(page, [975, 560, 25, 25])).toBeNull(); // مثلث این گوشه را داشت، بیضی نه.
});

test("نوشته داخلِ مثلث و ستاره: وسط می‌ماند، سطر می‌شکند، دوباره باز می‌شود و با شکل می‌آید", async ({
  page,
}) => {
  await newBoard(page);
  const triangle: Box = [200, 200, 260, 220];
  await drawShape(page, "مثلث", triangle);
  await page.mouse.dblclick(330, 330);
  const sentence = "این یک نوشته‌ی کمی بلندتر است";
  await page.keyboard.type(sentence);
  // همان لحظه‌ی نوشتن هم سطر شکسته و داخلِ شکل است.
  const box = (await editor(page).boundingBox())!;
  expect(box.width).toBeLessThan(180);
  expect(box.height).toBeGreaterThan(45);
  expect(await editor(page).evaluate((area) => area.scrollWidth - area.clientWidth)).toBe(0);
  expect(Math.abs(box.x + box.width / 2 - 330)).toBeLessThan(3);
  await shot(page, "4-typing");
  await page.keyboard.press("Escape");
  await expectPicked(page, "اندازه‌ی نوشته", "۲۰");
  await deselect(page);
  await expectInk(page, [170, 170, 320, 280], triangle); // چیزی از شکل بیرون نزده.
  expect(await ink(page, [290, 330, 80, 60])).not.toBeNull();

  // دوبار کلیک جایی از شکل که نوشته ندارد همان نوشته را باز می‌کند.
  await page.mouse.dblclick(250, 408);
  await expect(editor(page)).toHaveValue(sentence);
  await page.keyboard.press("Control+a");
  await page.keyboard.type("سلام");
  await page.keyboard.press("Escape");

  // جابه‌جایی و تکثیر هر دو را می‌بَرد.
  await deselect(page);
  await drag(page, [330, 347], [730, 347]);
  await deselect(page);
  await expectInk(page, [570, 170, 320, 280], [600, 200, 260, 220]);
  expect(await ink(page, [170, 170, 320, 280])).toBeNull();
  await page.mouse.click(730, 347);
  await page.keyboard.press("Control+d");
  await pause(page);
  await shot(page, "5-moved-and-doubled");
  await page.keyboard.press("Delete");
  await expect(bar(page)).toHaveCount(0);
  await saved(page);

  // در تبِ دیگر هم یک چیزند.
  const other = await page.context().newPage();
  await other.goto(page.url());
  await saved(other);
  await expect(async () => {
    await other.mouse.click(700, 830);
    await other.keyboard.press("Control+a");
    await expect(button(other, "اندازه‌ی نوشته")).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 10_000 });
  await shot(other, "6-other-tab");
  await other.close();

  // نوشته‌ای که خالی شد شکل را تنها می‌گذارد.
  await page.mouse.dblclick(730, 347);
  await expect(editor(page)).toHaveValue("سلام");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await page.keyboard.press("Escape");
  await deselect(page);
  await page.mouse.click(730, 419);
  await expect(button(page, "رنگِ زمینه")).toBeVisible();
  await expect(button(page, "اندازه‌ی نوشته")).toHaveCount(0);
});

test("قلم: رنگ و ضخامت، و استروکی که با رهاکردن عوض نمی‌شود", async ({ page }) => {
  await newBoard(page);
  await drawShape(page, "مثلث", [900, 200, 200, 160]);
  await button(page, "قلم").click();
  // چیزی که از قبل انتخاب بود رها می‌شود: نه نوار، نه دستگیره‌ای دورِ شکل.
  await expect(bar(page)).toHaveCount(0);
  await expectInk(page, [870, 160, 260, 230], [900, 200, 200, 160]);
  await button(page, "کلفت").click();
  await button(page, "قرمز").click();
  await shot(page, "7-pen");

  const corners: Point[] = [
    [200, 200],
    [600, 200],
    [200, 500],
    [600, 500],
  ];
  await page.mouse.move(...corners[0]!);
  await page.mouse.down();
  for (const corner of corners.slice(1)) await page.mouse.move(...corner, { steps: 25 });
  const around: Box = [160, 160, 480, 380];
  const whileDrawing = (await ink(page, around))!;
  await shot(page, "8-drawing");
  await page.mouse.up();
  await expectInk(page, around, whileDrawing);
  await expectInk(page, around, [194, 194, 412, 312]);
  await shot(page, "9-drawn");
  await saved(page);

  const other = await page.context().newPage();
  await other.goto(page.url());
  await saved(other);
  await shot(other, "10-other-tab");
  await other.close();

  await button(page, "انتخاب").click();
  await page.mouse.click(400, 200);
  await expectPicked(page, "خط", "قرمز", "کلفت");
  await page.keyboard.press("Control+z");
  await expect.poll(() => ink(page, around)).toBeNull();
});

test("روی گوشی: همه‌ی شکل‌ها، رنگ‌ها و ضخامت‌ها دیده می‌شوند و لمس می‌گیرند", async ({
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
  for (const viewport of [
    { width: 375, height: 812 },
    { width: 812, height: 375 },
  ]) {
    await phone.setViewportSize(viewport);
    for (const [tool, picker] of [
      ["شکل و خط", "شکل و خط"],
      ["قلم", "قلم"],
    ] as const) {
      await button(phone, tool).tap();
      const choices = await phone.getByRole("group", { name: picker }).getByRole("button").all();
      expect(choices.length).toBeGreaterThan(9);
      for (const choice of choices) await choice.click({ trial: true, timeout: 5_000 });
      await shot(phone, `11-${viewport.width}-${tool}`);
    }
  }
});

test("نوشته‌ی چندسطری بعد از رفرش و در تبِ دیگر همان سطرهاست", async ({ page }) => {
  await newBoard(page);
  // همکاری که از اول روی بورد است و نوشته را زنده می‌گیرد.
  const peer = await page.context().newPage();
  await peer.goto(page.url());
  await saved(peer);
  await page.bringToFront();

  const write = async (at: Point, text: string) => {
    await page.mouse.dblclick(...at);
    await expect(editor(page)).toBeVisible();
    await page.keyboard.type(text);
    await page.keyboard.press("Escape");
    await deselect(page);
    await pause(page);
  };
  const sentence = "این یک نوشته‌ی کمی بلندتر است که باید بشکند";
  await drawShape(page, "مستطیل", [140, 140, 200, 160]);
  await write([240, 220], sentence);
  await drawShape(page, "بیضی", [400, 140, 260, 200]);
  await write([530, 240], sentence);
  await drawShape(page, "لوزی", [720, 120, 300, 260]);
  await write([870, 250], sentence);
  await drawShape(page, "مثلث", [1080, 120, 260, 220]);
  await write([1210, 270], sentence);
  await button(page, "استیکی").click();
  await page.mouse.click(250, 520);
  await write([250, 520], "نشانیِ ما hamboom.ir/my-very-long-board-name است 🙂 و همین‌جا می‌ماند");
  // متنِ آزاد ظرف ندارد و هرگز نمی‌شکند.
  await write([1250, 520], `${sentence} ولی این یکی نه 🙂 hello`);
  await saved(page);

  // هر تب نمای خودش را دارد؛ با «همه‌ی بورد» یکی می‌شوند و عکس‌ها باید پیکسل‌به‌پیکسل یکی باشند.
  const whole = async (tab: Page, name: string) => {
    await tab.bringToFront();
    await tab.locator(".excalidraw-container").focus();
    await tab.keyboard.press("Shift+Digit1");
    await tab.waitForTimeout(600);
    await shot(tab, name);
    return tab.screenshot({ clip: { x: 110, y: 100, width: 1210, height: 690 } });
  };
  const written = await whole(page, "12-written");
  const same = async (tab: Page, name: string) => {
    await saved(tab);
    await expect(async () => {
      expect((await whole(tab, name)).equals(written)).toBe(true);
    }).toPass({ timeout: 8_000 });
  };
  await same(peer, "13-peer");
  await page.reload();
  await same(page, "14-reloaded");
});
