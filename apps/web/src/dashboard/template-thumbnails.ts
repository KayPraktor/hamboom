/**
 * تصویرِ قالب‌ها، همراهِ خودِ رابط (نه در انبار و نه در DTO): `pnpm templates:build` هر دو را از یک صحنه می‌سازد.
 * فقط نشانیِ فایل واردِ باندل می‌شود؛ خودِ تصویر وقتی گالری باز شد می‌آید.
 */
const urls = import.meta.glob<string>("./templates/*.png", {
  eager: true,
  query: "?url",
  import: "default",
});

/** `undefined` یعنی این نسخه‌ی رابط قالب را نمی‌شناسد (api تازه‌تر منتشر شده). */
export function templateThumbnail(slug: string): string | undefined {
  return urls[`./templates/${slug}.png`];
}
