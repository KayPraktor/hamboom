import { useEffect, useRef } from "react";

/** پنل‌های باز به ترتیبِ بازشدن. */
const open: { current: () => void }[] = [];

/**
 * `Esc` پنلِ باز را می‌بندد، هر جا که فوکوس باشد؛ اگر چند تا باز است فقط آخری را.
 *
 * شنونده روی `window` است، نه روی خودِ پنل: مرورگر فوکوس را از دکمه‌ای که حینِ کار غیرفعال می‌شود برمی‌دارد، و پنلی که فقط به کلیدِ
 * داخلِ خودش گوش بدهد بعد از آن دیگر با صفحه‌کلید بسته نمی‌شود. پنجره‌ی باز (`<dialog>`) روی پنل است و `Esc`ش مالِ خودش است.
 */
export function useEscape(onEscape: () => void): void {
  const latest = useRef(onEscape);
  useEffect(() => {
    latest.current = onEscape;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (
        event.key === "Escape" &&
        open.at(-1) === latest &&
        document.querySelector("dialog[open]") === null
      ) {
        latest.current();
      }
    };
    open.push(latest);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      open.splice(open.indexOf(latest), 1);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);
}
