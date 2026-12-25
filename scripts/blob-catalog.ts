/**
 * ★★ فهرستِ همه‌ی ردیف‌هایی که یک بلاب در باکتِ **snapshots** دارند — M7 گام‌های ۴٫۱ و ۵٫۱ (یافته‌ی F-3).
 *
 * تا M6 تنها ساکنِ این باکت `board_snapshots` بود و چهار اسکریپت همان یک جدول را جدا‌جدا می‌خواندند. از M7 قالب‌ها
 * (`templates.doc_storage_key`) و نسخه‌های بورد (`board_versions.storage_key`) هم همان‌جا هستند، و فراموش‌کردنِ یکی از آن چهار جا دو نتیجه‌ی بی‌صدا دارد: جاروبِ هفتگی بلاب را
 * **پاک می‌کند**، و مشقِ بازیابی نبودش را نمی‌بیند. پس مرجع یکی است و هر چهار از همین‌جا می‌خوانند.
 *
 * ⚠️ کلاسِ بلابِ نو در این باکت؟ یک `UNION ALL` همین‌جا، **در همان کامیت** و پیش از نوشتنِ اولین بلاب.
 *
 * ⚠️ بدونِ `deleted_at IS NULL`: قالبِ حذف‌نرم‌شده هنوز ردیف است و بلابش مرجع دارد.
 */

/** پیشوندِ کلیدِ سندِ قالب در باکتِ snapshots؛ snapshotِ بورد با `<boardId>/` شروع می‌شود. */
export const TEMPLATE_DOC_PREFIX = "templates/";

/** یک ردیفِ کاتالوگ. `null` یعنی «ردیف این را ثبت نکرده»، نه «هرچه بود قبول است». */
export interface CatalogRow {
  storageKey: string;
  byteSize: number | null;
  /** `state_vector`ِ ردیف؛ قالب ندارد و درستی‌اش با بازشدن و ناتهی‌بودن سنجیده می‌شود. */
  stateVector: Uint8Array | null;
}

/** ستون‌ها: `storage_key`، `byte_size`، `state_vector`. */
export const SNAPSHOT_BUCKET_CATALOG_SQL = `
  SELECT storage_key, byte_size, state_vector FROM board_snapshots
  UNION ALL
  SELECT storage_key, byte_size, state_vector FROM board_versions
  UNION ALL
  SELECT doc_storage_key, NULL::integer, NULL::bytea FROM templates`;
