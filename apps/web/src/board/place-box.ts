/** جای جعبه‌های شناورِ روی بوم. عددها پیکسل و از چپ و بالا، چون بوم آینه نمی‌شود (استثنای P6). */

export interface Edges {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Size {
  width: number;
  height: number;
}
export interface Place {
  left: number;
  top: number;
}

/** وقتی جعبه از جا بزرگ‌تر است `max` می‌بَرد: از لبه‌ی راست، یعنی شروعِ رابطِ راست‌به‌چپ، دیده می‌شود. */
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** حتی یک گوشه‌اش هم در دید باشد کافی است. */
export const isInSight = ({ left, top, right, bottom }: Edges, { width, height }: Size) =>
  right > 0 && left < width && bottom > 0 && top < height;

/** بالای هدف؛ جا نبود پایینش؛ آن هم نبود بالای صفحه. */
export function placeNear(
  target: Edges,
  { width, height }: Size,
  pane: Size,
  insets: Edges,
  gap: number,
): Place {
  const above = target.top - gap - height;
  const below = target.bottom + gap;
  let top = insets.top;
  if (above >= insets.top) top = above;
  else if (below >= insets.top && below + height <= pane.height - insets.bottom) top = below;
  return {
    left: clamp(
      (target.left + target.right - width) / 2,
      insets.left,
      pane.width - insets.right - width,
    ),
    top,
  };
}

/** منوی راست‌کلیک: از نقطه‌ی کلیک به چپ و پایین باز می‌شود و از صفحه بیرون نمی‌زند. */
export function placeMenu(
  { x, y }: { x: number; y: number },
  { width, height }: Size,
  pane: Size,
  margin: number,
): Place {
  const left = x - width >= margin ? x - width : x;
  return {
    left: clamp(left, margin, pane.width - margin - width),
    // برخلافِ لبه‌ها، از بالا نباید بیرون بزند: اولین گزینه‌ها آن‌جایند.
    top: Math.max(margin, Math.min(y, pane.height - margin - height)),
  };
}
