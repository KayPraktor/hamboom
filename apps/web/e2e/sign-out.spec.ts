import { expect, test } from "@playwright/test";

import { readFixtures } from "./fixtures.ts";
import { loginAs } from "./panel-ui.ts";

/** خروج روی کامپیوترِ مشترک — M7 ۷٫۵. تا پیش از این، باز کردنِ دوباره‌ی صفحه همان کاربر را بی‌رمز برمی‌گرداند. */
test("بعد از «خروج» نه همین تب، نه تبِ دیگر و نه کوکیِ نگه‌داشته‌شده کاربر را برنمی‌گردانَد", async ({
  page,
  context,
}) => {
  await loginAs(page, readFixtures().plainPhone);
  const other = await context.newPage();
  await other.goto("/dashboard");
  await expect(other.getByRole("button", { name: "خروج" })).toBeVisible();
  const stolen = (await context.cookies()).find((c) => c.name === "refresh_token");
  expect(stolen?.value).toBeTruthy();

  await page.getByRole("button", { name: "خروج" }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(other).toHaveURL(/\/login/);
  expect((await context.cookies()).find((c) => c.name === "refresh_token")).toBeUndefined();

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);

  // کوکی‌ای که پیش از خروج برداشته شده باشد هم دیگر نشست نمی‌سازد: سرور نشست را بسته، نه فقط مرورگر.
  await context.addCookies([stolen!]);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});
