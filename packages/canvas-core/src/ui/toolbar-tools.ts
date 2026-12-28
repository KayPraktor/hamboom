/**
 * فراداده‌ی ابزارهای نوار — گام ۴٫۲.
 *
 * خالص و مستقل از React، تا نگاشتِ میانبرها و کلیدهای i18n جدا از رندر
 * آزمودنی بمانند. برچسب‌ها **کلیدِ** i18n اند (`tool.*`)، نه متنِ ثابت — تا
 * از `@hamboom/i18n` بیایند و در یک جا نگهداری شوند.
 */

export type ToolId =
  | "select"
  | "hand"
  | "sticky"
  | "text"
  | "shape"
  | "connector"
  | "pen"
  | "image"
  | "frame"
  | "comment"
  | "eraser"
  | "laser";

export interface ToolMeta {
  id: ToolId;
  /** کلیدِ i18n برای برچسب/تولتیپ. */
  labelKey: string;
  /** میانبرِ تک‌حرفیِ کوچک. */
  shortcut: string;
}

export const HB_TOOLS: readonly ToolMeta[] = [
  { id: "select", labelKey: "tool.select", shortcut: "v" },
  { id: "hand", labelKey: "tool.hand", shortcut: "h" },
  { id: "sticky", labelKey: "tool.sticky", shortcut: "n" },
  { id: "text", labelKey: "tool.text", shortcut: "t" },
  { id: "shape", labelKey: "tool.shape", shortcut: "r" },
  { id: "connector", labelKey: "tool.connector", shortcut: "c" },
  { id: "pen", labelKey: "tool.pen", shortcut: "p" },
  { id: "image", labelKey: "tool.image", shortcut: "u" },
  { id: "frame", labelKey: "tool.frame", shortcut: "f" },
  { id: "comment", labelKey: "tool.comment", shortcut: "k" },
  { id: "eraser", labelKey: "tool.eraser", shortcut: "e" },
  { id: "laser", labelKey: "tool.laser", shortcut: "l" },
];

/** یک خانه‌ی نوارِ عمودی. کلیک رویش ابزارِ **اولش** را می‌گیرد؛ بقیه کنارِ همان دکمه انتخاب می‌شوند. */
export interface ToolbarSlot {
  id: string;
  labelKey: string;
  tools: readonly [ToolId, ...ToolId[]];
}

/**
 * چیدمانِ نوارِ عمودی: هشت دکمه برای دوازده ابزار. هم‌خانواده‌ها زیرِ یک دکمه‌اند و کم‌مصرف‌ها در «بیشتر» (`more`)، چون دوازده آیکونِ
 * پشتِ‌سرِهم یک ستونِ بلندِ یکدست می‌شد که هیچ‌چیزش پیدا نبود. میانبرها و `ToolId` دست نمی‌خورند.
 */
export const HB_TOOLBAR_SLOTS: readonly ToolbarSlot[] = [
  { id: "select", labelKey: "tool.select", tools: ["select"] },
  { id: "sticky", labelKey: "tool.sticky", tools: ["sticky"] },
  { id: "text", labelKey: "tool.text", tools: ["text"] },
  { id: "shape", labelKey: "tool.shapes", tools: ["shape", "connector"] },
  { id: "pen", labelKey: "tool.pen", tools: ["pen", "eraser"] },
  { id: "frame", labelKey: "tool.frame", tools: ["frame"] },
  { id: "comment", labelKey: "tool.comment", tools: ["comment"] },
  { id: "more", labelKey: "tool.more", tools: ["hand", "image", "laser"] },
];

/** نگاشتِ میانبر (حرفِ کوچک) → شناسه‌ی ابزار. */
export const HB_TOOL_SHORTCUTS: Readonly<Record<string, ToolId>> = Object.fromEntries(
  HB_TOOLS.map((tool) => [tool.shortcut, tool.id]),
);

/** آیا این کلید یک میانبرِ ابزار است؟ (حرفِ بزرگ/کوچک مهم نیست) */
export function toolForShortcut(key: string): ToolId | undefined {
  return HB_TOOL_SHORTCUTS[key.toLowerCase()];
}
