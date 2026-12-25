import { z } from "zod";

import { billingPeriod } from "./billing.ts";
import { commentAnchor } from "./comment.ts";
import { assignableBoardRole, boardAccessMode } from "./roles.ts";

/**
 * قراردادِ بدنه‌ی درخواست‌ها (zod) — منبعِ **واحدِ ورودی** برای `apps/api` (اعتبارسنجیِ زمانِ اجرا) و
 * `packages/sdk` (تایپِ ورودی). گام ۶ (تاییدِ دسته‌ایِ مالک — sdk حالا مصرف‌کننده‌شان است، ADR-021/M3-D2).
 *
 * ★ اینجا فقط **فرمت** سنجیده می‌شود، نه وجودِ منبع یا دسترسی — آن‌ها اعتبارِ تجاری‌اند و کارِ `apps/api`.
 * تا این نبود، هر بدنه یا در api دستی `typeof` می‌شد یا در sdk دوباره تعریف می‌شد؛ حالا یک تعریف، دو مصرف.
 *
 * ⚠️ **فاز ۲ی M4 دامنه‌اش را از «بدنه» به «ورودی» پهن کرد** (گام ۲٫۷): `zarinpalCallbackQuery`
 * یک **query** است نه بدنه، ولی همین‌جا می‌مانَد تا همه‌ی ورودی‌هایی که `apps/api` اعتبارسنجی
 * می‌کند یک خانه داشته باشند. (`pageQuery` در `primitives.ts` مانْد چون یک ترکیب‌گرِ **عمومیِ**
 * چنداندپوینتی است، نه ورودیِ یک مسیرِ مشخص.)
 */

const iranMobile = z
  .string()
  .regex(/^09\d{9}$/, "شماره‌ی موبایلِ ایران باید ۱۱ رقم و با ۰۹ آغاز شود");

/** نقش‌های قابلِ‌تخصیص در تیم — نه `owner` (سازنده است، انتقالِ مالکیت جداست). */
const assignableTeamRole = z.enum(["admin", "member", "guest"]);

export const otpRequestBody = z.object({ phone: iranMobile });
export type OtpRequestBody = z.infer<typeof otpRequestBody>;

export const otpVerifyBody = z.object({
  phone: iranMobile,
  code: z.string().regex(/^\d{6}$/, "کد باید ۶ رقم باشد"),
});
export type OtpVerifyBody = z.infer<typeof otpVerifyBody>;

export const patchMeBody = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  locale: z.enum(["fa", "en"]).optional(),
});
export type PatchMeBody = z.infer<typeof patchMeBody>;

export const createTeamBody = z.object({
  name: z.string().trim().min(1).max(120),
  slug: z
    .string()
    .regex(/^[a-z0-9-]{2,50}$/, "slug فقط حروفِ کوچکِ لاتین/عدد/خط‌تیره، ۲ تا ۵۰ نویسه")
    .optional(),
});
export type CreateTeamBody = z.infer<typeof createTeamBody>;

export const patchTeamBody = z.object({
  name: z.string().trim().min(1).max(120).optional(),
});
export type PatchTeamBody = z.infer<typeof patchTeamBody>;

export const patchMemberRoleBody = z.object({ role: assignableTeamRole });
export type PatchMemberRoleBody = z.infer<typeof patchMemberRoleBody>;

export const createInviteBody = z
  .object({
    phone: iranMobile.optional(),
    email: z.string().email("ایمیل نامعتبر").optional(),
    role: assignableTeamRole,
  })
  .refine((d) => d.phone !== undefined || d.email !== undefined, {
    message: "شماره یا ایمیل لازم است",
  });
export type CreateInviteBody = z.infer<typeof createInviteBody>;

export const createFolderBody = z.object({
  name: z.string().trim().min(1).max(120),
  parentId: z.string().uuid().optional(),
});
export type CreateFolderBody = z.infer<typeof createFolderBody>;

export const patchFolderBody = z.object({
  name: z.string().trim().min(1).max(120).optional(),
});
export type PatchFolderBody = z.infer<typeof patchFolderBody>;

export const createBoardBody = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  teamId: z.string().uuid("teamId باید UUID باشد").optional(),
  /** بورد با محتوای این قالب ساخته می‌شود (M7 فاز ۴). */
  templateId: z.string().uuid("templateId باید UUID باشد").optional(),
});
export type CreateBoardBody = z.infer<typeof createBoardBody>;

/**
 * ثبتِ نسخه — [ADR-077](../../../../ARCHITECTURE_DECISIONS.md#adr-077). نسخه‌ی خودکار را فقط سرور می‌سازد، پس نوعِ `auto` اینجا نیست.
 */
export const createBoardVersionBody = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("manual"), label: z.string().trim().min(1).max(120) }),
  z.object({ kind: z.literal("pre_restore") }),
]);
export type CreateBoardVersionBody = z.infer<typeof createBoardVersionBody>;

export const patchBoardBody = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  /** `null` یعنی «از فولدر خارج شود». */
  folderId: z.string().uuid().nullable().optional(),
});
export type PatchBoardBody = z.infer<typeof patchBoardBody>;

export const putAccessBody = z.object({
  accessMode: boardAccessMode,
  /** اگر true، توکنِ لینک از نو ساخته می‌شود (لینکِ قبلی و مهمان‌هایش باطل). */
  regenerate: z.boolean().optional(),
});
export type PutAccessBody = z.infer<typeof putAccessBody>;

export const resolveLinkBody = z.object({ linkToken: z.string().min(10) });
export type ResolveLinkBody = z.infer<typeof resolveLinkBody>;

export const addBoardMemberBody = z.object({
  userId: z.string().uuid("userId باید UUID باشد"),
  role: assignableBoardRole,
});
export type AddBoardMemberBody = z.infer<typeof addBoardMemberBody>;

export const patchBoardMemberRoleBody = z.object({ role: assignableBoardRole });
export type PatchBoardMemberRoleBody = z.infer<typeof patchBoardMemberRoleBody>;

// ── M7 فاز ۶ (کامنت) — ADR-078 ──

/** ⚠️ بایتِ صفر را Postgres در `text` نمی‌پذیرد؛ بدونِ این شرط به ۵۰۰ می‌رسید. */
const commentText = z
  .string()
  .trim()
  .min(1, "متنِ پیام خالی است.")
  .max(4000, "متنِ پیام بیش از ۴۰۰۰ نویسه است.")
  .refine((text) => !text.includes("\0"), "متنِ پیام نویسه‌ی نامعتبر دارد.");

/** پاسخ به یک گفت‌وگو، و ویرایشِ یک پیام. */
export const commentTextBody = z.object({ body: commentText });
export type CommentTextBody = z.infer<typeof commentTextBody>;

export const createCommentThreadBody = z.object({ anchor: commentAnchor, body: commentText });
export type CreateCommentThreadBody = z.infer<typeof createCommentThreadBody>;

/** بدونِ `threadId` یعنی همه‌ی منشن‌های من. */
export const readMentionsBody = z.object({
  threadId: z.string().uuid("threadId باید UUID باشد").optional(),
});
export type ReadMentionsBody = z.infer<typeof readMentionsBody>;

// ── M4 (billing)، فاز ۲ ─────────────────────────────────────────────────

/**
 * ورودیِ `POST /teams/:teamId/billing/checkout` — [PLAN §۵٫۲](../../../../PLAN.md).
 *
 * ★★ **هیچ فیلدِ ریالی اینجا نیست و نباید باشد.** خطِ آخرِ
 * [ADR-014](../../../../ARCHITECTURE_DECISIONS.md#adr-014): «مبلغ ارسالی به درگاه همیشه از
 * سرور محاسبه می‌شود؛ هیچ مبلغی از کلاینت پذیرفته نمی‌شود.» یک تست این را پین می‌کند.
 *
 * `couponCode` فقط یک رشته است — کوپن عمداً واردِ قرارداد نشد (M4-D2b).
 */
export const checkoutBody = z.object({
  planCode: z.string().min(1).max(30),
  period: billingPeriod,
  /**
   * ⚠️ سقف اجباری است: بدونِ آن `unitPrice * seats` می‌توانست از `Number.MAX_SAFE_INTEGER`
   * بگذرد و یک مبلغِ **گِردشده** به‌عنوان ریال ذخیره شود (نقضِ مستقیمِ P5) — و چون تنها
   * نگهبانِ عددِ نهایی داخلِ درگاه بود، این **بعد از** commitِ فاکتور رخ می‌داد.
   */
  seats: z.number().int().min(1).max(1000),
  couponCode: z.string().trim().min(1).max(40).optional(),
});
export type CheckoutBody = z.infer<typeof checkoutBody>;

/**
 * queryِ بازگشت از زرین‌پال — `GET /billing/zarinpal/callback?Authority=&Status=`
 * ([PLAN §۵٫۲](../../../../PLAN.md)). نام‌ها عمداً **PascalCase**اند: قراردادِ سیمِ درگاه است،
 * نه سلیقه‌ی ما. با تماسِ زنده در گام ۱٫۱ تایید شد که دقیقاً همین دو پارامتر می‌آیند.
 *
 * ⚠️ **`Status` عمداً `string`ِ آزاد است، نه `z.enum(["OK","NOK"])`** — و این خودش قاعده ۱ی
 * ADR-014 را در تایپ رمزگذاری می‌کند: به این مقدار **اصلاً اعتماد نمی‌شود**، پس اعتبارسنجیِ
 * سخت‌گیرانه‌اش هم بی‌معناست. تصمیم فقط با verifyِ سرور-به-سرور روی `Authority` گرفته می‌شود.
 * اگر enum بود، یک مقدارِ سومِ آینده باعثِ ۴۰۰ می‌شد و **یک پرداختِ واقعی را گم می‌کرد**.
 */
export const zarinpalCallbackQuery = z.object({
  Authority: z.string().min(1).max(80),
  Status: z.string(),
});
export type ZarinpalCallbackQuery = z.infer<typeof zarinpalCallbackQuery>;
