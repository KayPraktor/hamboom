import { z } from "zod";

import { isoDateTime, uuid } from "./primitives.ts";
import { userPublic } from "./user.ts";

/**
 * کامنت و منشن — [ADR-074](../../../../ARCHITECTURE_DECISIONS.md#adr-074) و
 * [ADR-078](../../../../ARCHITECTURE_DECISIONS.md#adr-078)، M7 فاز ۶ (تاییدِ مالک ۱۴۰۵/۱۰/۰۳).
 */

/** مختصاتِ بوم — هرگز آینه نمی‌شود، حتی در RTL (P6). سقف فقط جلوی عددِ بی‌معنا را می‌گیرد. */
const coordinate = z.number().min(-1e9).max(1e9);
const fraction = z.number().min(0).max(1);

/**
 * جای سنجاق.
 *
 * ★ سنجاقِ چسبیده جای **نسبی** را داخلِ عنصر نگه می‌دارد (کسری از عرض و ارتفاع) تا با جابه‌جایی و تغییرِ اندازه دنبالش برود، و جای
 * **مطلق** را برای روزی که عنصر حذف شده باشد: گفت‌وگو نباید با عنصرش گم شود.
 */
export const commentAnchor = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("point"), x: coordinate, y: coordinate }),
  z.object({
    kind: z.literal("element"),
    elementId: z.string().min(1).max(64),
    relX: fraction,
    relY: fraction,
    x: coordinate,
    y: coordinate,
  }),
]);
export type CommentAnchor = z.infer<typeof commentAnchor>;

export const comment = z.object({
  id: uuid,
  threadId: uuid,
  author: userPublic,
  /** متنِ ساده. منشن به‌شکلِ `<@uuid>` در آن می‌نشیند و نامش از `mentions` می‌آید. */
  body: z.string(),
  mentions: z.array(userPublic),
  createdAt: isoDateTime,
  editedAt: isoDateTime.nullable(),
});
export type Comment = z.infer<typeof comment>;

export const commentThread = z.object({
  id: uuid,
  boardId: uuid,
  anchor: commentAnchor,
  createdBy: userPublic,
  createdAt: isoDateTime,
  resolvedAt: isoDateTime.nullable(),
  resolvedBy: userPublic.nullable(),
  /** به ترتیبِ زمان؛ گفت‌وگوی بی‌پیام وجود ندارد. */
  comments: z.array(comment).min(1),
});
export type CommentThread = z.infer<typeof commentThread>;

/** یک ردیفِ «منشن‌های من». */
export const mention = z.object({
  commentId: uuid,
  threadId: uuid,
  boardId: uuid,
  boardTitle: z.string(),
  author: userPublic,
  body: z.string(),
  mentions: z.array(userPublic),
  createdAt: isoDateTime,
  readAt: isoDateTime.nullable(),
});
export type Mention = z.infer<typeof mention>;
