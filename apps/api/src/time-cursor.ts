/**
 * cursorِ فهرست‌هایی که به ترتیبِ «زمان، بعد شناسه» صفحه‌بندی می‌شوند: بوردها و پرداخت‌های پنل.
 *
 * ⚠️ زمان **متنِ خودِ Postgres** است (`col::text`)، نه `Date`: ستون میکروثانیه دارد و `Date` میلی‌ثانیه، و همان گِردکردن
 * روی مرزِ صفحه ردیف جا می‌انداخت.
 */
export function encodeTimeCursor(atText: string, id: string): string {
  return Buffer.from(`${atText}|${id}`, "utf8").toString("base64url");
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `null` = cursorِ خراب ⇒ ۴۰۰ (همان قاعده‌ی audit: سکوت یعنی صفحه‌ی تکراری). */
export function decodeTimeCursor(cursor: string): { at: string; id: string } | null {
  const text = Buffer.from(cursor, "base64url").toString("utf8");
  const sep = text.lastIndexOf("|");
  if (sep <= 0) return null;
  const at = text.slice(0, sep);
  const id = text.slice(sep + 1);
  // ★ متن به `::timestamptz` داده می‌شود؛ این‌جا فقط شکلِ کلی سنجیده می‌شود تا cursorِ خراب ۴۰۰ بگیرد نه ۵۰۰.
  if (Number.isNaN(Date.parse(at)) || !UUID_RE.test(id)) return null;
  return { at, id };
}
