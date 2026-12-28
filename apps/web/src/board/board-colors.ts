import { HB_STICKY_PALETTE } from "@hamboom/canvas-core";

export interface BoardColor {
  name: string;
  value: string;
}

/** رنگِ خط و نوشته: پررنگ، تا روی بومِ سفید دیده شود. مشکی همان پیش‌فرضِ موتور است. */
export const INK_COLORS: readonly BoardColor[] = [
  { name: "مشکی", value: "#1e1e1e" },
  { name: "خاکستری", value: "#868e96" },
  { name: "سفید", value: "#ffffff" },
  { name: "قهوه‌ای", value: "#846358" },
  { name: "قرمز", value: "#e03131" },
  { name: "نارنجی", value: "#e8590c" },
  { name: "زرد", value: "#f08c00" },
  { name: "سبز", value: "#2f9e44" },
  { name: "فیروزه‌ای", value: "#0c8599" },
  { name: "آبی", value: "#1971c2" },
  { name: "بنفش", value: "#6741d9" },
  { name: "صورتی", value: "#c2255c" },
];

/** «بی‌رنگ» به زبانِ موتور. */
export const NO_FILL = "transparent";

/** زمینه‌ی شکل: ملایم، تا نوشته‌ی مشکیِ داخلش خوانا بماند؛ همان رنگ‌های استیکی. */
export const FILL_COLORS: readonly BoardColor[] = [
  { name: "بی‌رنگ", value: NO_FILL },
  { name: "سفید", value: "#ffffff" },
  ...HB_STICKY_PALETTE.filter(({ key }) => key !== "gray" && key !== "black").map(
    ({ nameFa, bg }) => ({ name: nameFa, value: bg }),
  ),
];

/** رنگ در سند گاهی بزرگ نوشته شده و گاهی کوچک. */
export const sameColor = (a: string | null | undefined, b: string) =>
  a?.toLowerCase() === b.toLowerCase();
