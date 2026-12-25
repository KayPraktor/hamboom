import { z } from "zod";

import { uuid } from "./primitives.ts";

/**
 * قالبِ آماده — [PLAN §۵٫۱](../../../../PLAN.md)، M7 فاز ۴ (تاییدِ مالک ۱۴۰۵/۱۰/۰۳).
 *
 * ★ فقط فیلدهایی که گالری مصرف می‌کند. `thumbnailUrl` نیست چون تصویرِ قالب‌ها همراهِ خودِ رابط است، و
 * `tags`/`usageCount`/`isPremium` چون هیچ‌چیز نشانشان نمی‌دهد؛ ستون‌هایشان در دیتابیس هست.
 */
export const templateCategories = [
  "brainstorm",
  "retrospective",
  "flowchart",
  "mindmap",
  "planning",
  "strategy",
  "ux_research",
  "education",
  "other",
] as const;
export const templateCategory = z.enum(templateCategories);
export type TemplateCategory = z.infer<typeof templateCategory>;

export const template = z.object({
  id: uuid,
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  category: templateCategory,
});
export type Template = z.infer<typeof template>;
