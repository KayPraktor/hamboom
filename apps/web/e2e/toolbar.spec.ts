import { expect, test } from "@playwright/test";

import { readFixtures } from "./fixtures.ts";
import { loginAs, pickMoreTool } from "./panel-ui.ts";

/**
 * نوار ابزارِ بورد با کلیک و چیدمانِ واقعی. تست‌های واحدش (`Toolbar.test.tsx`، `tool-flyout.test.tsx`) این سه را نمی‌بینند: فوکوس که به
 * بورد برمی‌گردد، تاریخچه‌ی واقعیِ واگرد، و این‌که روی گوشی چیزی روی دکمه‌ها نیفتاده باشد.
 */
test("پیکان از کنارِ «شکل و خط»، واگرد و ازنو، منوی «بیشتر»، و گوشیِ ایستاده و خوابیده", async ({
  page,
}) => {
  await loginAs(page, readFixtures().plainPhone);
  await page.getByRole("button", { name: "بوردِ جدید" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /بوردِ خالی/ })
    .click();
  await expect(page).toHaveURL(/\/b\//);
  await expect(page.getByText("ذخیره شد")).toBeVisible({ timeout: 30_000 });

  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const undo = button("واگرد");
  const redo = button("ازنو");
  await expect(undo).toHaveAttribute("aria-disabled", "true");

  await button("شکل و خط").click();
  await button("پیکان").click();
  await page.mouse.move(400, 300);
  await page.mouse.down();
  await page.mouse.move(600, 400, { steps: 5 });
  await page.mouse.up();
  await expect(undo).toHaveAttribute("aria-disabled", "false");
  await undo.click();
  await expect(undo).toHaveAttribute("aria-disabled", "true");
  await expect(redo).toHaveAttribute("aria-disabled", "false");

  // منو که بسته می‌شود فوکوس باید داخلِ بورد بمانَد، وگرنه این کلید به آن نمی‌رسد.
  await pickMoreTool(page, "دست");
  await page.keyboard.press("Control+Shift+Z");
  await expect(redo).toHaveAttribute("aria-disabled", "true");

  for (const viewport of [
    { width: 375, height: 812 },
    { width: 812, height: 375 },
  ]) {
    await page.setViewportSize(viewport);
    await button("استیکی").click();
    // `trial` کلیک نمی‌کند، فقط می‌سنجد که چیزی روی دکمه نیفتاده و کلیک به خودش می‌رسد.
    for (const name of ["انتخاب", "زرد", "سبز", "گزینه‌های بورد"]) {
      await button(name).click({ trial: true, timeout: 5_000 });
    }
    await page.screenshot({ path: test.info().outputPath(`toolbar-${viewport.width}.png`) });
  }
});
