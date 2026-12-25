import { expect, test } from "@playwright/test";

import { readFixtures } from "./fixtures.ts";
import { loginAs, passStepUpIfAsked } from "./panel-ui.ts";

/**
 * «واریز کردم» → «ردِ ادعا» → دوباره در انتظارِ واریز، از رابطِ واقعیِ هر دو طرف (M7 گام ۱٫۲، ADR-075).
 *
 * مسابقه‌ها و ممیزی را `billing:transfer` می‌سنجد؛ این‌جا فقط چیزی سنجیده می‌شود که آن نمی‌بیند: این‌که
 * اپراتور دکمه را **می‌بیند**، شماره‌ای که صفحه می‌فرستد همانی است که نشان می‌دهد، و مشتری نتیجه را می‌فهمد.
 */
const fixtures = readFixtures();

test("★★ مشتری واریز اعلام می‌کند، staff شماره‌ی کهنه را نمی‌تواند رد کند، شماره‌ی تازه را رد می‌کند", async ({
  browser,
}) => {
  const customer = await (await browser.newContext()).newPage();
  const staff = await (await browser.newContext()).newPage();

  await loginAs(staff, fixtures.staffPhone);
  await staff.goto(`/panel/payments/${fixtures.paymentId}`);
  const authority = await staff.getByText(/^CT[0-9a-f]{32}$/).textContent({ timeout: 20_000 });
  // هنوز کسی ادعا نکرده ⇒ چیزی برای رد نیست.
  await expect(staff.getByRole("button", { name: "تاییدِ واریز و فعال‌سازی" })).toBeVisible();
  await expect(staff.getByRole("button", { name: "ردِ ادعا" })).toHaveCount(0);

  await loginAs(customer, fixtures.targetPhone);
  await customer.goto(`/payment/transfer/${authority!}`);
  const claim = async (ref: string): Promise<void> => {
    await customer.getByLabel("شماره‌ی پیگیری یا مرجعِ واریز").fill(ref);
    await customer.getByRole("button", { name: "واریز کردم" }).click();
    await expect(customer.getByText(`آخرین شماره‌ای که ثبت کردی: ${ref}`)).toBeVisible({
      timeout: 15_000,
    });
  };
  await claim("111111");

  const question: string[] = [];
  staff.on("dialog", (d) => {
    question.push(d.message());
    void d.accept();
  });
  const reason = staff.getByLabel("این واریز نیامده؟");
  const rejectButton = staff.getByRole("button", { name: "ردِ ادعا" });
  const reject = async (): Promise<void> => {
    await reason.fill("در صورت‌حساب نبود");
    await rejectButton.click();
  };

  await staff.reload();
  await expect(staff.getByRole("cell", { name: "111111" })).toBeVisible({ timeout: 20_000 });

  // ★★ مشتری اصلاحش می‌کند در حالی که صفحه‌ی اپراتور هنوز شماره‌ی قبلی را نشان می‌دهد.
  await claim("222222");
  await reject();
  const conflict = staff.getByText("کاربر شماره‌ی واریز را عوض کرده است");
  if (await passStepUpIfAsked(staff, conflict)) await reject();
  await expect(conflict).toBeVisible({ timeout: 15_000 });
  expect(question.at(-1)).toContain("111111");
  // و صفحه خودش تازه شده: شماره‌ی نو همین حالا روبه‌روی اپراتور است.
  await expect(staff.getByRole("cell", { name: "222222" })).toBeVisible({ timeout: 15_000 });
  await expect(reason).toHaveValue("");

  await reject();
  await expect(
    staff.getByText("ادعا رد شد. پرداخت باز مانده و کاربر می‌تواند دوباره اعلام کند."),
  ).toBeVisible({ timeout: 15_000 });
  await expect(rejectButton).toHaveCount(0);
  expect(question.at(-1)).toContain("222222");

  await customer.reload();
  await expect(customer.getByText("در انتظارِ واریزِ تو")).toBeVisible({ timeout: 20_000 });
  await expect(customer.getByText("آخرین شماره‌ای که ثبت کردی")).toHaveCount(0);
});
