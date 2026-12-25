import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeAll } from "vitest";

// ★ کتابخانه این دو قلاب را فقط یک بار، هنگامِ import، ثبت می‌کند. `pnpm verify` همه‌ی فایل‌ها را در **یک** فرایند اجرا می‌کند،
//   پس بدونِ این‌ها فقط اولین فایل پاک‌سازی می‌شد و بقیه رابطِ تستِ قبلی را هم می‌دیدند.
beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterEach(cleanup);

// روتر بعد از هر رفتن اسکرول می‌کند و jsdom به‌جایش خطا چاپ می‌کند.
window.scrollTo = () => {};

// jsdom هنوز `showModal`/`close`ِ عنصرِ dialog را ندارد (نسخه‌ی ۲۵). فوکوس، پس‌زمینه و Esc در E2E سنجیده می‌شوند، نه این‌جا.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
  this.dispatchEvent(new Event("close"));
};
