import { expect, test } from "@playwright/test";

import { readFixtures } from "./fixtures.ts";
import { loginAs } from "./panel-ui.ts";

/**
 * قطعیِ اتصال خروج نیست. تا پیش از این، یک refreshِ بی‌جواب کسی را که وارد بود به فرمِ ورود می‌فرستاد.
 *
 * شمارِ تلاش‌ها، «معلق» و صفحه‌ی دعوت در تست‌های واحدند؛ این‌جا کوکیِ واقعی، sdkِ واقعی و خودِ مرورگر.
 */
test("قطعیِ کوتاه دیده نمی‌شود و قطعیِ طولانی کاربر را از نشانی‌اش بیرون نمی‌بَرد", async ({
  page,
}) => {
  await loginAs(page, readFixtures().plainPhone);
  const signedIn = async () => {
    await expect(page.getByRole("button", { name: "خروج" })).toBeVisible();
    await expect(page).toHaveURL(/\/inbox$/);
  };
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
