/**
 * خطای برگشتی از api — قالبِ یکسانِ §۵ (`{ error: { code, message, requestId } }`) + وضعیتِ HTTP.
 *
 * ★ فیلدهای **صریح** (نه parameter property) — sdk هم زیرِ Node (تست/SSR) اجرا می‌شود و strip-only
 * پارامتر-پراپرتی را نمی‌پذیرد (همان درسِ `errors.ts`ِ api / `auth-core`).
 */
export class SdkError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | undefined;
  readonly details: unknown;

  constructor(
    status: number,
    code: string,
    message: string,
    requestId?: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "SdkError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

/**
 * سرور واقعاً جواب داده، یا فقط به او نرسیده‌ایم؟
 *
 * ★ قطعیِ شبکه، ۵xx و «الان نه» (۴۰۸ و ۴۲۹) درباره‌ی خودِ کاربر چیزی نمی‌گویند. اگر «جواب» شمرده شوند، یک
 * قطعیِ کوتاه کسی را که وارد شده به صفحه‌ی ورود می‌فرستد.
 */
export function isServerAnswer(error: unknown): error is SdkError {
  return (
    error instanceof SdkError && error.status < 500 && error.status !== 408 && error.status !== 429
  );
}
