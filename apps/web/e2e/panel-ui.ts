import { expect, type Locator, type Page } from "@playwright/test";

import { OTP_CODE } from "./fixtures.ts";

/** دو کارِ مشترکِ specهای پنل روی **رابطِ واقعی** — از `panel.spec.ts` جدا شد (M7 گام ۱٫۲). */

/** ورود از فرمِ واقعی: شماره → کد. `OTP_DEV_FIXED_CODE` کد را قطعی می‌کند. */
export async function loginAs(page: Page, phone: string): Promise<void> {
  await page.goto("/login");
  await fillLogin(page, phone);
  // ★ انتظار روی **مقصد**، نه یک تایمر: ورودِ موفق به داشبورد می‌رود.
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 20_000 });
}

/** همان فرم، وقتی خودِ اپ کاربر را به صفحه‌ی ورود آورده؛ مقصدش را صدازننده می‌سنجد. */
export async function fillLogin(page: Page, phone: string): Promise<void> {
  await page.getByLabel("شماره‌ی موبایل").fill(phone);
  await page.getByRole("button", { name: "ارسال کد" }).click();
  await page.getByLabel("کد ورود").fill(OTP_CODE);
  await page.getByRole("button", { name: "ورود" }).click();
}

/** ابزارهای کم‌مصرفِ بورد (دست، تصویر، لیزر) دکمه‌ی خودشان را ندارند و زیرِ «بیشتر» اند. */
export async function pickMoreTool(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "بیشتر", exact: true }).click();
  await page.getByRole("menuitemradio", { name }).click();
}

/**
 * ★ step-upِ درجا: فرمِ ۴۲۸ ظاهر می‌شود، کد می‌گیریم، تایید می‌کنیم.
 *
 * ⚠️ کد به شماره‌ی **خودِ staff** می‌رود و سرور شماره را از ردیفِ او می‌خوانَد — این فرم
 * شماره نمی‌گیرد. با `OTP_DEV_FIXED_CODE` همان کدِ ثابت است.
 */
export async function passStepUpIfAsked(page: Page, settled: Locator): Promise<boolean> {
  const prompt = page.getByText("این عمل تاییدِ دوباره می‌خواهد");
  // ⚠️⚠️ **`isVisible()` صبر نمی‌کند** — و این یک باگِ واقعیِ همین فایل بود: بی این انتظار،
  //    درست بعد از کلیک پرسیده می‌شد و پاسخِ ۴۲۸ هنوز نرسیده بود (کادرِ دلیل `disabled` و
  //    درخواست در پرواز) ⇒ «نپرسید» گزارش می‌شد. پس اول روی **یکی از دو مقصد** صبر می‌کنیم
  //    و بعد تصمیم می‌گیریم؛ نه تایمر، نه حدس.
  await expect(prompt.or(settled).first()).toBeVisible({ timeout: 20_000 });
  // ★★ **شرطی، و این یک ویژگیِ مستند است نه نوسان:** تازگیِ step-up در ستونِ
  //    `users.step_up_verified_at` می‌نشیند، یعنی **per-user** نه per-session (ADR-066 §۳).
  //    پس تستِ دومِ همین سوئیت که همان staff را تایید کرده، این یکی را از ۴۲۸ معاف می‌کند.
  //    اگر این‌جا `toBeVisible` سخت می‌گذاشتیم، تست به **ترتیبِ اجرا** گره می‌خورد و روزی که
  //    کسی تست‌ها را جابه‌جا کند بی‌دلیل قرمز می‌شد.
  if (!(await prompt.isVisible())) return false;
  await page.getByRole("button", { name: "درخواستِ کد" }).click();
  await page.getByLabel("کدِ پیامکی").fill(OTP_CODE);
  await page.getByRole("button", { name: "تایید", exact: true }).click();
  await expect(page.getByLabel("کدِ پیامکی")).toBeHidden({ timeout: 15_000 });
  return true;
}
