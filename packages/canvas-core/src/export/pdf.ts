/**
 * نویسنده‌ی حداقلیِ PDF: یک صفحه، یک تصویر، بی‌اتلاف — M7 گام ۲٫۲، [ADR-072](../../../../ARCHITECTURE_DECISIONS.md#adr-072).
 *
 * کتابخانه نیست چون همه‌ی نیازِ ما همین است: ۵۱۰ کیلوبایت (`pdf-lib`) در برابرِ این فایل، با پیکسلِ یکسان. روزی که
 * چند صفحه یا متنِ قابلِ‌انتخاب لازم شد، همان روز باید کتابخانه آورد، نه اینجا را بزرگ کرد.
 */

/** تصویر به‌شکلِ ردیف‌های RGBA؛ یک‌جا خوانده نمی‌شود تا بومِ ۱۰۰ مگاپیکسلی دو بار در حافظه ننشیند. */
export interface PixelSource {
  width: number;
  height: number;
  readRows(y: number, rows: number): Uint8ClampedArray;
}

export interface PdfOptions {
  title: string;
  /** چند پیکسل برای هر واحدِ صحنه. کاغذ با این عوض نمی‌شود، تراکمِ تصویر می‌شود. */
  pixelsPerUnit: number;
}

/** هر واحدِ صحنه یک پیکسلِ CSS است: ۹۶ در اینچ، در برابرِ ۷۲ نقطه‌ی PDF. */
const POINTS_PER_UNIT = 0.75;
/** بزرگ‌ترین ضلعِ صفحه در خواننده‌های PDF. */
const MAX_POINTS = 14_400;
const STRIP_PIXELS = 4_000_000;

/** ردیف‌ها با فیلترِ Subِ PNG: هر بایت منهای همان کانال در پیکسلِ قبلی. */
function filterRows(rgba: Uint8ClampedArray, width: number, rows: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(rows * (1 + width * 3));
  let o = 0;
  let i = 0;
  for (let row = 0; row < rows; row++) {
    out[o++] = 1;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let x = 0; x < width; x++, i += 4) {
      out[o++] = rgba[i]! - r;
      out[o++] = rgba[i + 1]! - g;
      out[o++] = rgba[i + 2]! - b;
      r = rgba[i]!;
      g = rgba[i + 1]!;
      b = rgba[i + 2]!;
    }
  }
  return out;
}

async function compress(source: PixelSource): Promise<Uint8Array<ArrayBuffer>[]> {
  const deflate = new CompressionStream("deflate");
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const reader = deflate.readable.getReader();
  const collected = (async () => {
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      chunks.push(next.value);
    }
  })();

  const writer = deflate.writable.getWriter();
  const strip = Math.max(1, Math.floor(STRIP_PIXELS / source.width));
  for (let y = 0; y < source.height; y += strip) {
    const rows = Math.min(strip, source.height - y);
    await writer.write(filterRows(source.readRows(y, rows), source.width, rows));
  }
  await writer.close();
  await collected;
  return chunks;
}

/** UTF-16BE با BOM؛ تنها شکلی که عنوانِ فارسی در همه‌ی خواننده‌ها درست دیده می‌شود. */
function hexText(text: string): string {
  let hex = "FEFF";
  for (let i = 0; i < text.length; i++) hex += text.charCodeAt(i).toString(16).padStart(4, "0");
  return hex;
}

export async function encodePdf(source: PixelSource, options: PdfOptions): Promise<Blob> {
  const { width, height } = source;
  const image = await compress(source);
  const imageLength = image.reduce((sum, chunk) => sum + chunk.length, 0);

  const scale = Math.min(
    POINTS_PER_UNIT / options.pixelsPerUnit,
    MAX_POINTS / Math.max(width, height),
  );
  const pageWidth = (width * scale).toFixed(2);
  const pageHeight = (height * scale).toFixed(2);
  const content = `q ${pageWidth} 0 0 ${pageHeight} 0 0 cm /I Do Q`;

  const objects: (string | Uint8Array<ArrayBuffer>)[][] = [
    ["<</Type/Catalog/Pages 2 0 R>>"],
    ["<</Type/Pages/Kids[3 0 R]/Count 1>>"],
    [
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pageWidth} ${pageHeight}]/Resources<</XObject<</I 5 0 R>>>>/Contents 4 0 R>>`,
    ],
    [`<</Length ${content.length}>>stream\n${content}\nendstream`],
    [
      `<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/FlateDecode/DecodeParms<</Predictor 15/Colors 3/BitsPerComponent 8/Columns ${width}>>/Length ${imageLength}>>stream\n`,
      ...image,
      "\nendstream",
    ],
    [`<</Title<${hexText(options.title)}>/Producer(Hamboom)>>`],
  ];

  const parts: (string | Uint8Array<ArrayBuffer>)[] = [];
  let position = 0;
  // همه‌ی رشته‌ها ASCII اند، پس طولِ رشته همان تعدادِ بایت است.
  const push = (part: string | Uint8Array<ArrayBuffer>) => {
    parts.push(part);
    position += part.length;
  };

  push("%PDF-1.7\n");
  const offsets = objects.map((body, index) => {
    const offset = position;
    push(`${index + 1} 0 obj\n`);
    body.forEach(push);
    push("\nendobj\n");
    return offset;
  });
  const xref = position;
  const rows = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${rows}`);
  push(`trailer\n<</Size ${objects.length + 1}/Root 1 0 R/Info 6 0 R>>\n`);
  push(`startxref\n${xref}\n%%EOF\n`);

  return new Blob(parts, { type: "application/pdf" });
}
