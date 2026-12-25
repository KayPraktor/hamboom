const SATURATION = 65;
const LIGHTNESS = 60;

function hueForId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash % 360;
}

/**
 * رنگِ حضورِ **قطعی** از شناسه‌ی کاربر — یک هیو از هشِ ساده. User DTO رنگِ حضور
 * ندارد، پس همین‌جا مشتق می‌شود؛ همان کاربر همیشه همان رنگ را می‌گیرد.
 */
export const colorForId = (id: string): string =>
  `hsl(${hueForId(id)} ${SATURATION}% ${LIGHTNESS}%)`;

/** روشناییِ نسبیِ WCAG برای همان رنگ. */
function luminance(hue: number): number {
  const lightness = LIGHTNESS / 100;
  const amplitude = (SATURATION / 100) * Math.min(lightness, 1 - lightness);
  const channel = (offset: number): number => {
    const k = (offset + hue / 30) % 12;
    const value = lightness - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
}

/** سیاه یا سفید، هر کدام روی `colorForId` خواناتر است: زرد متنِ تیره می‌خواهد و آبی متنِ روشن. */
export const textColorForId = (id: string): string =>
  // ۰٫۱۷۹ همان جایی است که کنتراستِ سیاه و سفید برابر می‌شود.
  luminance(hueForId(id)) > 0.179 ? "#000000" : "#ffffff";
