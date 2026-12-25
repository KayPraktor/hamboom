import { z } from "zod";

import { isoDateTime, uuid } from "./primitives.ts";
import { userPublic } from "./user.ts";

/**
 * نسخه‌ی بورد (تاریخچه) — [ADR-077](../../../../ARCHITECTURE_DECISIONS.md#adr-077)، M7 فاز ۵ (تاییدِ مالک ۱۴۰۵/۱۰/۰۳).
 *
 * ★ محتوای نسخه اینجا نیست: بایت است، نه JSON، و مسیرِ خودش را دارد.
 */
export const boardVersionKinds = ["auto", "manual", "pre_restore"] as const;
export const boardVersionKind = z.enum(boardVersionKinds);
export type BoardVersionKind = z.infer<typeof boardVersionKind>;

export const boardVersion = z.object({
  id: uuid,
  kind: boardVersionKind,
  /** نامی که کاربر داده؛ نسخه‌ی خودکار و نسخه‌ی پیش از بازگردانی نام ندارند. */
  label: z.string().nullable(),
  createdAt: isoDateTime,
  /** `null` برای نسخه‌ی خودکار، و برای سازنده‌ای که حسابش دیگر نیست. */
  createdBy: userPublic.nullable(),
  /** `null` یعنی فعلاً پاک نمی‌شود: آخرین نسخه‌ی هر بورد می‌مانَد تا نسخه‌ی بعدی بیاید. */
  expiresAt: isoDateTime.nullable(),
});
export type BoardVersion = z.infer<typeof boardVersion>;
