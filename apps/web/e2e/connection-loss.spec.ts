import { expect, test, type Page } from "@playwright/test";

import { readFixtures } from "./fixtures.ts";
import { loginAs } from "./panel-ui.ts";

/**
 * قطعیِ اتصال خروج نیست. تا پیش از این، یک refreshِ بی‌جواب کسی را که وارد بود به فرمِ ورود می‌فرستاد.
 *
 * شمارِ تلاش‌ها، «معلق» و صفحه‌ی دعوت در تست‌های واحدند؛ این‌جا کوکیِ واقعی، sdkِ واقعی و خودِ مرورگر.
 */
const expectSignedIn = async (page: Page) => {
  await expect(page.getByRole("button", { name: "خروج" })).toBeVisible();
  await expect(page).toHaveURL(/\/inbox$/);
};

test("قطعیِ کوتاه دیده نمی‌شود و قطعیِ طولانی کاربر را از نشانی‌اش بیرون نمی‌بَرد", async ({
  page,
}) => {
  await loginAs(page, readFixtures().plainPhone);
  const signedIn = () => expectSignedIn(page);
  await page.goto("/inbox");
  await signedIn();

  await page.route("**/auth/refresh", (route) => route.abort("timedout"), { times: 1 });
  await page.reload();
  await signedIn();

  await page.route("**/auth/refresh", (route) => route.fulfill({ status: 502, body: "<html>" }));
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("اتصال برقرار نیست", { timeout: 15_000 });
  await expect(page).toHaveURL(/\/inbox$/);

  await page.unroute("**/auth/refresh");
  await page.getByRole("button", { name: "دوباره تلاش کن" }).click();
  await signedIn();
});

/** ⚠️ از Node فرستاده می‌شود، نه با `route.fetch`: آن یکی کوکیِ پاسخ را در همین مرورگر می‌نشانَد و جواب گم نمی‌شود. */
test("★★ سرور نشست را تازه کرد ولی جوابش گم شد: کاربر وارد می‌مانَد، همین حالا و بارِ بعد", async ({
  page,
}) => {
  await loginAs(page, readFixtures().plainPhone);
  await page.goto("/inbox");
  await expectSignedIn(page);

  const lost: number[] = [];
  await page.route(
    "**/auth/refresh",
    async (route) => {
      const { cookie } = await route.request().allHeaders();
      const answer = await fetch(route.request().url(), {
        method: "POST",
        headers: { cookie: cookie ?? "" },
      });
      lost.push(answer.status);
      await route.abort("connectionreset");
    },
    { times: 2 },
  );
  await page.reload();
  await expectSignedIn(page);
  expect(lost).toEqual([200, 200]);

  await page.reload();
  await expectSignedIn(page);
});

test("★★ دو تب که با هم باز می‌شوند هر دو وارد می‌مانند", async ({ page, context }) => {
  await loginAs(page, readFixtures().plainPhone);
  await page.goto("/inbox");
  await expectSignedIn(page);
  const second = await context.newPage();

  // هر دو refresh تا رسیدنِ دیگری نگه داشته می‌شوند تا با **یک** کوکی بروند.
  const waiting: (() => void)[] = [];
  const cookies: (string | undefined)[] = [];
  await context.route(
    "**/auth/refresh",
    async (route) => {
      cookies.push((await route.request().allHeaders()).cookie);
      await new Promise<void>((resolve) => {
        waiting.push(resolve);
        if (waiting.length === 2) waiting.forEach((go) => go());
      });
      await route.continue();
    },
    { times: 2 },
  );
  await Promise.all([page.reload(), second.goto("/inbox")]);
  await expectSignedIn(page);
  await expectSignedIn(second);
  expect(cookies[0]).toBeTruthy();
  expect(cookies[1]).toBe(cookies[0]);

  await second.reload();
  await expectSignedIn(second);
});
