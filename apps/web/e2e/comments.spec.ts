import { expect, type Locator, type Page, test } from "@playwright/test";

import { readFixtures } from "./fixtures.ts";
import { fillLogin, loginAs } from "./panel-ui.ts";

/**
 * کامنت، منشن و لینکِ اشتراک با دو کاربرِ واقعی در دو مرورگر (M7 فاز ۶).
 *
 * مجوزها، نشت‌نکردنِ وجودِ بورد و سقف‌ها در `pnpm boards:comments` سنجیده می‌شوند. این‌جا فقط آنچه آن سنجه نمی‌بیند: سنجاق روی **بوم**
 * (که دنبالِ عنصر می‌رود و با حذفش گم نمی‌شود)، خبرِ زنده، و راهِ کاملِ یک نفر از لینک تا گفت‌وگو و از منشن تا همان گفت‌وگو.
 */

const saved = (page: Page) => expect(page.getByText("ذخیره شد")).toBeVisible({ timeout: 30_000 });
const pins = (page: Page) => page.locator(".comment-pin");
const thread = (page: Page) => page.getByRole("dialog", { name: "گفت‌وگو" });
const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`) });

async function center(target: Locator): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox();
  if (box === null) throw new Error("روی صفحه نیست");
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}
/** پیکسل‌های زردِ استیکی روی بوم؛ صفر یعنی استیکی نیست. */
const yellow = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(
      ".board-canvas canvas.excalidraw__canvas.static",
    );
    if (!canvas) return 0;
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i]! > 250 && data[i + 1]! > 244 && data[i + 2]! > 170 && data[i + 2]! < 185) count++;
    }
    return count;
  });

/**
 * صفحه‌ی «در دسترس نیست» می‌مانَد: یک دقیقه بعد نه دوباره توکن خواسته و نه بوردِ خالی را نشان داده. درخواستِ آخر مرز است، تا هرچه پیش از
 * آن راه افتاده دیده شده باشد.
 */
async function staysClosed(page: Page): Promise<void> {
  const refusal = page.getByText("بوم در دسترس نیست");
  await expect(refusal).toBeVisible();
  const askedAgain: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/rt-token")) askedAgain.push(request.url());
  });
  await page.clock.fastForward(60_000);
  await page.evaluate(() => fetch("/", { cache: "no-store" }).then((response) => response.text()));
  expect(askedAgain).toEqual([]);
  await expect(refusal).toBeVisible();
}

test("از لینک تا کامنت، از منشن تا همان گفت‌وگو؛ سنجاق دنبالِ استیکی می‌رود و بعد از حذفش می‌مانَد", async ({
  page: owner,
  browser,
}) => {
  const { plainPhone, targetPhone } = readFixtures();
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  const urls: string[] = [];
  const referers: string[] = [];
  for (const context of [owner.context(), guestContext]) {
    context.on("request", (request) => {
      if (!/^(http|ws)/.test(request.url())) return;
      urls.push(request.url());
      referers.push(request.headers().referer ?? "");
    });
  }

  // هر خطایی که سرورِ همگام‌سازی به مهمان می‌گوید. کامنت‌گذار بوردی را که قبلاً ویرایش شده دوباره باز می‌کند و چیزی نمی‌نویسد؛
  // تا فاز ۸ همین باز کردن پیامِ «اجازه‌ی ویرایش ندارید» می‌گرفت، چون مرورگرش سندی را که داشت پس می‌فرستاد.
  const refused: string[] = [];
  guest.on("console", (message) => {
    if (message.text().includes("اجازه‌ی ویرایش")) refused.push(message.text());
  });

  // تا وقتی روشن است، از سرور فقط خودِ تغییرِ سند (پیامِ نوعِ ۰) به مهمان می‌رسد، نه حضور و نه «ذخیره شد».
  let onlyEdits = false;
  await guestContext.routeWebSocket(/\/rt\b/, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((message) => {
      if (!onlyEdits || message[0] === 0) socket.send(message);
    });
  });

  // ── مالک: یک استیکی و یک کامنت رویش ──
  await loginAs(owner, plainPhone);
  await owner.getByRole("button", { name: "بوردِ جدید" }).click();
  await owner
    .getByRole("dialog")
    .getByRole("button", { name: /بوردِ خالی/ })
    .click();
  await expect(owner).toHaveURL(/\/b\//);
  await saved(owner);
  await owner.getByRole("button", { name: "استیکی", exact: true }).click();
  await owner.mouse.click(500, 350);
  await owner.keyboard.press("Escape");
  await saved(owner);
  await owner.keyboard.press("k");
  await owner.mouse.click(520, 330);
  await owner
    .getByRole("dialog", { name: "کامنتِ تازه" })
    .getByRole("textbox")
    .fill("این بخش هنوز ناقص است");
  await owner.keyboard.press("Control+Enter");
  await expect(thread(owner)).toContainText("این بخش هنوز ناقص است");
  await expect(pins(owner)).toHaveCount(1);
  const threadUrl = owner.url();

  // ── مالک: لینکی که با آن می‌شود کامنت گذاشت ──
  await owner.getByRole("button", { name: "اشتراک‌گذاری", exact: true }).click();
  const share = owner.getByRole("dialog", { name: "اشتراک‌گذاری" });
  await share.getByRole("radio", { name: "هر کس لینک دارد، کامنت می‌گذارد" }).check();
  await shot(owner, "1-share-before-save");
  await share.getByRole("button", { name: "ذخیره‌ی دسترسی" }).click();
  const link = await share.getByRole("textbox", { name: "لینکِ بورد" }).inputValue();
  expect(link).toMatch(/\/s#[\w-]{32}$/);
  await shot(owner, "2-share-link");
  await owner.keyboard.press("Escape");
  await expect(share).toBeHidden();

  // ── مهمانِ واردنشده: لینک ⇒ ورود ⇒ خودِ بورد ──
  await guest.goto(link);
  await expect(guest).toHaveURL(/\/login$/);
  await guest.reload(); // مقصد با رفرشِ صفحه‌ی ورود گم نمی‌شود.
  await fillLogin(guest, targetPhone);
  await expect(guest).toHaveURL(/\/b\/[\w-]+$/, { timeout: 20_000 });
  await expect(pins(guest)).toHaveCount(1, { timeout: 15_000 });
  await expect(guest.getByText("فقط کامنت")).toBeVisible();
  await expect(guest.getByRole("button", { name: "استیکی", exact: true })).toHaveCount(0);

  // ── کامنت‌گذار عنصر را نمی‌تواند تکان دهد، ولی جواب می‌دهد و مالک زنده می‌بیند ──
  await pins(guest).click();
  await expect(thread(guest)).toContainText("این بخش هنوز ناقص است");
  const pinBefore = await center(pins(guest));
  const { x, y } = pinBefore;
  await guest.mouse.move(x + 40, y + 60);
  await guest.mouse.down();
  await guest.mouse.move(x + 240, y + 60, { steps: 8 });
  await guest.mouse.up();
  await guest.keyboard.press("Delete");
  await thread(guest).getByRole("textbox").fill("فردا کاملش می‌کنم");
  await thread(guest).getByRole("button", { name: "فرستادن" }).click();
  await expect(thread(owner)).toContainText("فردا کاملش می‌کنم", { timeout: 15_000 });
  await shot(guest, "3-commenter");
  // گفت‌وگوی باز همان لحظه خوانده‌شده حساب می‌شود؛ منشن باید به کسی برسد که جلوی چشمش نیست.
  await guest.keyboard.press("Escape");
  await expect(thread(guest)).toBeHidden();

  // ── مالک استیکی را می‌کشد: سنجاق در هر دو مرورگر دنبالش می‌رود ──
  const from = await center(pins(owner));
  const guestFrom = await center(pins(guest));
  await owner.mouse.move(450, 420);
  await owner.mouse.down();
  await owner.mouse.move(650, 520, { steps: 10 });
  await owner.mouse.up();
  const to = { x: from.x + 200, y: from.y + 100 };
  const guestTo = { x: guestFrom.x + 200, y: guestFrom.y + 100 };
  await expect.poll(() => center(pins(owner))).toEqual(to);
  await expect.poll(() => center(pins(guest))).toEqual(guestTo);

  // سنجاق به خودِ تغییر وصل است، نه به خبرهای کنارش: هر حضور یا «ذخیره شد»ی صفحه را دوباره می‌کشد و جاماندنش را می‌پوشانَد.
  onlyEdits = true;
  await owner.keyboard.press("Control+z");
  await expect.poll(() => center(pins(owner))).toEqual(from);
  await expect.poll(() => center(pins(guest))).toEqual(guestFrom);
  await owner.keyboard.press("Control+Shift+z");
  await expect.poll(() => center(pins(owner))).toEqual(to);
  await expect.poll(() => center(pins(guest))).toEqual(guestTo);
  onlyEdits = false;

  // ── منشن: @ ⇒ انتخابِ نام ⇒ فرستادن ──
  const reply = thread(owner).getByRole("textbox");
  await reply.click();
  await reply.pressSequentially("ممنون @");
  // مهمان بعد از باز شدنِ پنل با لینک آمد؛ خودِ مالک هم پیشنهاد نمی‌شود، پس فهرست فقط یک نفر دارد.
  const suggestion = owner.getByRole("option");
  await expect(suggestion).toHaveCount(1);
  await shot(owner, "4-suggestions");
  const guestName = (await suggestion.textContent())!.trim();
  await owner.keyboard.press("Enter");
  await expect(reply).toHaveValue(`ممنون @${guestName} `);
  await owner.keyboard.press("Control+Enter");
  await expect(thread(owner).getByText(`@${guestName}`)).toBeVisible();

  // ── استیکی حذف می‌شود، گفت‌وگو نه ──
  const beforeDelete = await center(pins(owner));
  await owner.mouse.click(600, 540);
  await owner.keyboard.press("Delete");
  await expect.poll(() => yellow(owner)).toBe(0);
  expect(await center(pins(owner))).toEqual(beforeDelete);
  await shot(owner, "5-element-deleted");
  // و بعد از بارگذاریِ دوباره هم، چون جای آخر در خودِ سند است نه در حافظه‌ی این تب.
  await saved(owner);
  await owner.reload();
  await saved(owner);
  await expect(pins(owner)).toHaveCount(1);
  await expect.poll(() => center(pins(owner))).toEqual(beforeDelete);

  // ── مهمان: شمارنده، «منشن‌های من»، و همان گفت‌وگو ──
  await guest.goto("/dashboard");
  const counter = guest.getByRole("link", { name: "منشن‌های من، ۱ خوانده‌نشده" });
  await expect(counter).toBeVisible({ timeout: 15_000 });
  await counter.click();
  await expect(guest).toHaveURL(/\/inbox$/);
  await shot(guest, "6-inbox");
  await guest.getByRole("listitem").getByRole("link").click();
  await expect(guest).toHaveURL(threadUrl);
  await expect(thread(guest)).toContainText(`ممنون @${guestName}`);
  await guest.getByRole("link", { name: "بازگشت به داشبورد" }).click();
  await expect(guest.getByRole("link", { name: "منشن‌های من", exact: true })).toBeVisible();
  await shot(guest, "7-dashboard");

  // ── بستنِ لینک: مهمان دیگر به بورد نمی‌رسد، حتی همان که بازش دارد ──
  await guest.clock.install();
  await guest.goto(threadUrl);
  await expect(pins(guest)).toHaveCount(1, { timeout: 15_000 });
  await saved(guest);
  await owner.getByRole("button", { name: "اشتراک‌گذاری", exact: true }).click();
  await share.getByRole("radio", { name: "خصوصی" }).check();
  const accessSaved = owner.waitForResponse(
    (response) => response.request().method() === "PUT" && response.url().endsWith("/access"),
  );
  await share.getByRole("button", { name: "ذخیره‌ی دسترسی" }).click();
  expect((await accessSaved).status()).toBe(200);
  await guest.clock.fastForward(46_000); // تا نوبتِ تازه‌کردنِ توکن، ۴۵ ثانیه
  await staysClosed(guest);
  expect(refused).toEqual([]);
  await guest.reload();
  await staysClosed(guest);
  await guest.goto(link);
  await expect(guest.getByRole("alert")).toHaveText("لینک نامعتبر یا غیرفعال است.");

  // توکنِ لینک نه در نشانیِ هیچ درخواستی هست و نه در هدرهایش (Referer)؛ هر دو به لاگِ سرور می‌روند. همه‌ی درخواست‌ها هم‌مبدأاند.
  const token = link.split("#")[1]!;
  expect(referers.some((referer) => referer.endsWith("/login"))).toBe(true);
  expect(
    [...urls.map((url) => url.split("#")[0]!), ...referers].filter((sent) => sent.includes(token)),
  ).toEqual([]);
  expect([...new Set(urls.map((url) => new URL(url).hostname))]).toEqual(["127.0.0.1"]);
});
