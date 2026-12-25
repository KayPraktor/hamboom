import { z } from "zod";

/**
 * نقشِ کاربر روی یک بورد — منبعِ حقیقتِ `BoardRole` اینجاست
 * ([ADR-043](../../../../ARCHITECTURE_DECISIONS.md#adr-043)، [PLAN §۵٫۱](../../../../PLAN.md)).
 * `ydoc-schema` این آرایه را وارد می‌کند و برای پروتکلِ سیمش re-export می‌کند.
 *
 * ⚠️ **ترتیب معنا دارد:** روی سیمِ WSِ `ydoc-schema` با **ایندکس** می‌رود، پس فقط می‌شود به
 * **انتها** اضافه کرد — جابه‌جایی یعنی کلاینتِ قدیمی نقشِ اشتباه، بدترین باگِ مجوز. یک تست پینش می‌کند.
 */
export const boardRoles = ["owner", "editor", "commenter", "viewer"] as const;
export const boardRole = z.enum(boardRoles);
export type BoardRole = z.infer<typeof boardRole>;

/**
 * نقش‌های قابلِ‌تخصیص به عضوِ بورد (ورودیِ `POST /boards/:id/members`).
 *
 * ★ `satisfies readonly BoardRole[]` تضمین می‌کند هر عضو **حتماً** یک `boardRole` است — یک
 * تایپوی «editer» یا نقشی که در `boardRoles` نباشد خطای کامپایل می‌دهد، پس واگرایی از
 * `boardRoles` **ساختاراً ناممکن** است (نه یک زیرمجموعه‌ی مستقل که ممکن است از قلم بیفتد).
 * `commenter` تا M7 فاز ۶ بیرون بود تا «نقشِ بی‌اثر» ساخته نشود؛ با کامنت آمد. روی سند همچنان مثلِ
 * `viewer` فقط می‌خوانَد.
 */
export const assignableBoardRoles = [
  "owner",
  "editor",
  "commenter",
  "viewer",
] as const satisfies readonly BoardRole[];
export const assignableBoardRole = z.enum(assignableBoardRoles);
export type AssignableBoardRole = z.infer<typeof assignableBoardRole>;

/** نقشِ کاربر در تیم — [PLAN §۵٫۱](../../../../PLAN.md). */
export const teamRoles = ["owner", "admin", "member", "guest"] as const;
export const teamRole = z.enum(teamRoles);
export type TeamRole = z.infer<typeof teamRole>;

/**
 * حالتِ دسترسیِ بورد — [PLAN §۵٫۱](../../../../PLAN.md).
 *
 * برخلافِ `boardRole` روی سیم با ایندکس نمی‌رود. `link_comment` در M7 فاز ۶ با خودِ کامنت آمد.
 */
export const boardAccessModes = [
  "private",
  "team",
  "link_view",
  "link_comment",
  "link_edit",
] as const;
export const boardAccessMode = z.enum(boardAccessModes);
export type BoardAccessMode = z.infer<typeof boardAccessMode>;
