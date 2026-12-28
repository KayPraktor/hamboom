/**
 * تاریخِ جلالی در نمایش — [ADR-018](../../../ARCHITECTURE_DECISIONS.md#adr-018).
 *
 * ذخیره‌سازی همیشه UTC است؛ تبدیل به تقویم جلالی و منطقه‌ی زمانیِ تهران **فقط
 * اینجا، در لایه‌ی نمایش** انجام می‌شود — با `Intl.DateTimeFormat` و کلندرِ
 * `persian`ِ بومیِ زبان، بدون هیچ کتابخانه‌ی تبدیلِ تاریخ. ارقامِ خروجی هم به‌طور
 * خودکار فارسی‌اند چون locale برابر `fa-IR` است.
 */

const TEHRAN = "Asia/Tehran";
const LOCALE = "fa-IR-u-ca-persian";

const dateFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TEHRAN,
  year: "numeric",
  month: "long",
  day: "numeric",
});

const dateTimeFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TEHRAN,
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const shortDateFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TEHRAN,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** «۳ مرداد ۱۴۰۵» */
export function formatJalaliDate(date: Date): string {
  return dateFmt.format(date);
}

/** «۳ مرداد ۱۴۰۵، ۱۴:۳۰» */
export function formatJalaliDateTime(date: Date): string {
  return dateTimeFmt.format(date);
}

/** «۱۴۰۵/۰۵/۰۳» — فشرده، برای جدول و لیست. */
export function formatJalaliShort(date: Date): string {
  return shortDateFmt.format(date);
}

const numericParts = new Intl.DateTimeFormat("en-US-u-ca-persian", {
  timeZone: TEHRAN,
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

/**
 * اجزای عددیِ جلالیِ یک تاریخ (سال/ماه/روز) — با ارقامِ **لاتین**، نه نمایشی.
 * برای منطق (شماره‌ی فاکتور، «امروز نوروز است؟») و آزمونِ دقیقِ مرزها.
 */
export function jalaliParts(date: Date): { year: number; month: number; day: number } {
  const parts = numericParts.formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  return { year: get("year"), month: get("month"), day: get("day") };
}

/**
 * سالِ جلالیِ یک تاریخ به‌صورت **عدد** (نه رشته‌ی فارسی) — برای شماره‌ی فاکتور
 * (`HB-1405-000123`) که رشته‌ای لاتین است، نه نمایشی (ADR-018).
 */
export function jalaliYear(date: Date): number {
  return jalaliParts(date).year;
}

const timeFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TEHRAN,
  hour: "2-digit",
  minute: "2-digit",
});

const DAY_MS = 86_400_000;

/** «امروز ۱۴:۳۰»، «دیروز ۱۴:۳۰»، و قدیمی‌تر «۱۴۰۵/۱۰/۰۵». مرزِ روز نیمه‌شبِ تهران است. */
export function formatJalaliRecent(date: Date, now: Date = new Date()): string {
  const day = formatJalaliShort(date);
  if (day === formatJalaliShort(now)) return `امروز ${timeFmt.format(date)}`;
  if (day === formatJalaliShort(new Date(now.getTime() - DAY_MS))) {
    return `دیروز ${timeFmt.format(date)}`;
  }
  return day;
}
