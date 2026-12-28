import { toolForShortcut, type ToolId } from "@hamboom/canvas-core";

/** کلیدهایی که موتور برای قلم و تصویرِ **خودش** دارد؛ هم‌بوم هر دو را جدا ساخته، پس به همان‌ها می‌روند. */
const ENGINE_KEYS: Readonly<Record<string, ToolId>> = { x: "pen", "7": "pen", "9": "image" };

function toolForKey({ key, code, shiftKey }: KeyboardEvent): ToolId | undefined {
  // Shift+H و Shift+V در موتور عنصر را برمی‌گردانند.
  if (shiftKey) return undefined;
  // با صفحه‌کلیدِ فارسی `key` حرفِ فارسی است و فقط `code` می‌گوید کدام دکمه بود. برای حرفِ لاتین خودِ حرف معتبر است (AZERTY).
  const letter = /^[a-z]$/i.test(key) ? key : (/^Key([A-Z])$/.exec(code)?.[1] ?? key);
  return ENGINE_KEYS[letter.toLowerCase()] ?? toolForShortcut(letter);
}

/**
 * کلیدهای بورد، **پیش از** موتور.
 *
 * موتور برای بیشترِ همین حرف‌ها ابزارِ خودش را دارد و وقتی فوکوس روی بوم است زودتر می‌گرفتشان: P قلمِ موتور را روشن می‌کرد، L خط می‌کشید
 * و V استیکی را خاموش نمی‌کرد. پس شنونده در فازِ capture روی `window` است، و کلیدی که `onKey` قبولش کند (`true`) به موتور نمی‌رسد.
 */
export function bindBoardKeys(
  onKey: (event: KeyboardEvent, tool: ToolId | undefined) => boolean,
): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    // هنگام تایپ داخل استیکی/فیلد، میانبرها نباید بپرند وسط.
    if (target && ["TEXTAREA", "INPUT", "SELECT"].includes(target.tagName)) return;
    // Ctrl/Cmd/Alt دستِ موتور و UndoManager است (Ctrl+Z، ADR-035) — دست نزن.
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    // پنجره‌ی باز (پیش‌نمایشِ نسخه) بومِ خودش را دارد؛ کلیدهایش مالِ بوردِ زنده نیست.
    if (document.querySelector("dialog[open]") !== null) return;
    if (!onKey(event, toolForKey(event))) return;
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("keydown", onKeyDown, { capture: true });
  return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
}
