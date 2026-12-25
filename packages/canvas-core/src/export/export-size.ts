/**
 * اندازه‌ی تصویرِ خروجی و سقفش — M7 گام ۳٫۳، [ADR-072](../../../../ARCHITECTURE_DECISIONS.md#adr-072).
 *
 * ★ سقف روی **مساحت** است، نه تعدادِ عنصر: ۵۰۰۰ عنصرِ پراکنده در ۲× یک بومِ ۴۰۷ مگاپیکسلی می‌خواهد که Chromium
 * **بی‌خطا** شفاف تحویلش می‌دهد. اندازه‌گیری در `PROGRESS-M7-completion.md` گام ۲٫۱.
 */

/** ~۴۰۰MB حافظه. Chromium تا ۲۶۸ مگاپیکسل و Firefox ۱۶۲ دستِ‌کم تا ۵۳۷ را می‌پذیرد. */
export const HB_EXPORT_MAX_PIXELS = 100_000_000;

/** بلندترین ضلع. Chromium ۶۵۵۳۵ را می‌پذیرد؛ نصفش برای مرورگرهایی است که ضلع را ۱۶ بیتیِ علامت‌دار نگه می‌دارند. */
export const HB_EXPORT_MAX_SIDE = 32_767;

export interface ExportSize {
  width: number;
  height: number;
  /** مقیاسی که واقعاً به کار می‌رود؛ شاید کمتر از خواسته‌شده. */
  scale: number;
}

/** `width` و `height` در واحدِ صحنه‌اند و خروجی در پیکسل. */
export function fitExportSize(
  width: number,
  height: number,
  requestedScale: number,
  maxPixels: number = HB_EXPORT_MAX_PIXELS,
): ExportSize {
  const scale = Math.min(
    requestedScale,
    Math.sqrt(maxPixels / (width * height)),
    HB_EXPORT_MAX_SIDE / Math.max(width, height),
  );
  return {
    width: Math.ceil(width * scale),
    height: Math.ceil(height * scale),
    scale,
  };
}
