import { detectBaseDirection } from "../text/bidi";

/** نامِ خانواده داخلِ فایل؛ اگر خواننده `@font-face` را نفهمد، فونتِ نصب‌شده‌ی هم‌نام به کار می‌آید. */
const FAMILY = "Vazirmatn";
const ARABIC_SCRIPT = /\p{Script=Arabic}/u;

/**
 * متنِ SVGِ موتور را برای فارسی درست می‌کند (روی همان سند، در جا) — [ADR-072](../../../../ARCHITECTURE_DECISIONS.md#adr-072).
 *
 * ۱. **فونت:** موتور فقط فونت‌های خودش را داخلِ فایل می‌گذارد و هیچ‌کدام حرفِ فارسی ندارند.
 * ۲. **جا:** موتور لنگرِ هر متنِ راست‌به‌چپ را `end` می‌گذارد. در SVG «end»ِ یک خطِ rtl لبه‌ی **چپ** است، پس متنِ
 *    راست‌چین به اندازه‌ی عرضِ خودش به راست پرت می‌شود. جهت هم از همان تابعی می‌آید که بوم می‌خوانَد.
 *
 * @param fontDataUri فونت به‌شکلِ `data:`، تا فایل به هیچ نشانیِ بیرونی وابسته نباشد.
 */
export function repairSvgText(svg: SVGSVGElement, fontDataUri: string): void {
  let hasPersian = false;

  for (const text of svg.querySelectorAll("text")) {
    const content = text.textContent ?? "";
    const direction = detectBaseDirection(content);
    if (text.getAttribute("text-anchor") !== "middle") {
      // موتور x را برای چپ‌چین صفر و برای راست‌چین «عرضِ عنصر» می‌گذارد.
      const alignedRight = Number(text.getAttribute("x")) > 0;
      text.setAttribute("text-anchor", alignedRight === (direction === "rtl") ? "start" : "end");
    }
    text.setAttribute("direction", direction);

    if (!ARABIC_SCRIPT.test(content)) continue;
    hasPersian = true;
    const [first = FAMILY, ...rest] = (text.getAttribute("font-family") ?? "").split(", ");
    text.setAttribute("font-family", [first, FAMILY, ...rest].join(", "));
  }

  if (!hasPersian) return;
  const style = svg.ownerDocument.createElementNS(svg.namespaceURI, "style");
  style.textContent = `@font-face { font-family: ${FAMILY}; src: url(${fontDataUri}) format("woff2"); }`;
  svg.prepend(style);
}
