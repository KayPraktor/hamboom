import { expect, test } from "@playwright/test";

import { gotoDemo } from "./helpers";

/**
 * نگهبانِ فونتِ بوم — M7 گام ۳٫۰.
 *
 * دو `@font-face`ِ هم‌نام فقط وقتی با `unicode-range` ترکیب می‌شوند که **وزنشان یکی** باشد. از M1 تا M7 وزنِ ما
 * `100 900` بود و وزنِ موتور `400`، پس مرورگر فقط گروهِ موتور را برمی‌داشت و فارسی با فونتِ سیستم کشیده می‌شد.
 * faceِ ما در فهرستِ فونت‌ها **بود**، برای همین هیچ تستی ندیدش. اینجا عرض سنجیده می‌شود، نه فهرست.
 */

const PERSIAN = "برنامه‌ریزی";
const LATIN = "Hamboom board";
/** وزنی که موتور برای هر خانواده ثبت می‌کند؛ مرجعِ فارسی باید با همان وزن اندازه گرفته شود. */
const FAMILIES = { Excalifont: 400, Virgil: 400, Nunito: 500 } as const;

for (const [family, weight] of Object.entries(FAMILIES)) {
  test(`${family}: فارسی با Vazirmatn کشیده می‌شود و لاتین با فونتِ خودِ موتور`, async ({
    page,
  }) => {
    await gotoDemo(page);
    const width = await page.evaluate(
      async ({ family, weight, PERSIAN, LATIN }) => {
        const fonts = {
          persian: `20px ${family}`,
          vazirmatn: `${weight} 20px 'Vazirmatn Variable'`,
          missing: "20px hb-no-such-font",
        };
        for (const text of [PERSIAN, LATIN]) {
          for (const font of Object.values(fonts)) await document.fonts.load(font, text);
        }
        const ctx = document.createElement("canvas").getContext("2d")!;
        const measure = (font: string, text: string) => {
          ctx.font = font;
          return ctx.measureText(text).width;
        };
        return {
          persian: measure(fonts.persian, PERSIAN),
          vazirmatn: measure(fonts.vazirmatn, PERSIAN),
          persianMissing: measure(fonts.missing, PERSIAN),
          latin: measure(fonts.persian, LATIN),
          latinMissing: measure(fonts.missing, LATIN),
        };
      },
      { family, weight, PERSIAN, LATIN },
    );

    // کنترل: اگر فونتِ سیستم اتفاقاً هم‌عرض باشد، دو ادعای بعدی چیزی ثابت نمی‌کنند.
    expect(Math.abs(width.vazirmatn - width.persianMissing)).toBeGreaterThan(1);
    expect(width.persian).toBeCloseTo(width.vazirmatn, 1);
    expect(Math.abs(width.latin - width.latinMissing)).toBeGreaterThan(1);
  });
}

test("فونتِ فارسی پیش از اولین رندرِ بوم بار شده است (ADR-017)", async ({ page }) => {
  // صفحه‌ی دمو خودش متنِ بومی ندارد، پس اگر بوم آن را بار نکند هیچ‌کس نمی‌کند.
  await gotoDemo(page);
  expect(
    await page.evaluate((text) => document.fonts.check("20px Excalifont", text), PERSIAN),
  ).toBe(true);
});
