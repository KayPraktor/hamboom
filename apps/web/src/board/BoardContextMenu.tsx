import { Fragment, useEffect, useLayoutEffect, useRef } from "react";

import type { BoardMenuAction, BoardMenuItem } from "./board-menu-items.ts";
import { Floating } from "./Floating.tsx";
import { placeMenu, type Size } from "./place-box.ts";

export interface BoardContextMenuProps {
  items: readonly BoardMenuItem[];
  /** پیکسلِ همین لایه. */
  at: { x: number; y: number };
  paneSize: () => Size;
  onPick: (action: BoardMenuAction) => void;
  onClose: () => void;
}

/** منوی راست‌کلیکِ بوم. بازبودنش یعنی mount بودنش. برگرداندنِ فوکوس به بوم با صاحبِ منو است. */
export function BoardContextMenu({ items, at, paneSize, onPick, onClose }: BoardContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useLayoutEffect(() => {
    const menu = ref.current!;
    const options = () => [...menu.querySelectorAll("button")];
    options()[0]?.focus();

    const onPointerDown = (event: PointerEvent) => {
      if (!menu.contains(event.target as Node)) closeRef.current();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const all = options();
      const now = all.indexOf(document.activeElement as HTMLButtonElement);
      const next = {
        ArrowDown: now + 1,
        ArrowUp: now - 1 + all.length,
        Home: 0,
        End: all.length - 1,
        Escape: null,
        Tab: null,
      }[event.key];
      if (next === undefined) return;
      // موتور همین کلیدها را خودش هم می‌فهمد: چیزِ انتخاب‌شده را جابه‌جا یا رها می‌کند.
      event.preventDefault();
      event.stopPropagation();
      if (next === null) closeRef.current();
      else all[next % all.length]?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown, { capture: true });
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, { capture: true });
      window.removeEventListener("keydown", onKeyDown, { capture: true });
    };
  }, []);

  return (
    <div
      ref={ref}
      className="board-floats board-floats--menu"
      onContextMenu={(event) => event.preventDefault()}
    >
      <Floating
        className="board-context-menu"
        role="menu"
        aria-label="گزینه‌های بوم"
        place={(size) => placeMenu(at, size, paneSize(), 8)}
      >
        {items.map(({ id, label, keys, apart }) => (
          <Fragment key={id}>
            {apart && <div role="separator" className="board-context-menu__line" />}
            <button
              type="button"
              role="menuitem"
              className="board-context-menu__item"
              aria-label={label}
              onClick={() => {
                onClose();
                onPick(id);
              }}
            >
              <span>{label}</span>
              {keys !== undefined && <kbd dir="ltr">{keys}</kbd>}
            </button>
          </Fragment>
        ))}
      </Floating>
    </div>
  );
}
