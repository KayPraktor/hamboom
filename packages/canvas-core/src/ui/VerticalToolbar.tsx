import { t } from "@hamboom/i18n";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";

import { toolIcon, type ToolbarIconId } from "./toolbar-icons";
import { HB_TOOLBAR_SLOTS, HB_TOOLS, type ToolId } from "./toolbar-tools";

/**
 * نوارِ عمودیِ بورد: هشت دکمه برای دوازده ابزار (`HB_TOOLBAR_SLOTS`)، و زیرش واگرد و ازنو.
 *
 * آنچه کنارِ یک دکمه باز می‌شود (انتخابگرِ ابزارِ روشن، منوی «بیشتر»، راهنمای نام) فرزندِ **ریشه** است، نه کارتِ دکمه‌ها: کارت روی
 * صفحه‌ی کوتاه خودش می‌پیچد و هرچه داخلش باشد را می‌بُرد. جایش را `Beside` از روی خودِ دکمه حساب می‌کند.
 */

export interface ToolbarHistory {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

interface VerticalToolbarProps {
  activeTool: ToolId;
  onSelectTool: (id: ToolId) => void;
  flyout?: ReactNode;
  history?: ToolbarHistory;
}

const KEY_OF = Object.fromEntries(
  HB_TOOLS.map(({ id, shortcut }) => [id, shortcut.toUpperCase()]),
) as Record<ToolId, string>;

export function VerticalToolbar({
  activeTool,
  onSelectTool,
  flyout,
  history,
}: VerticalToolbarProps) {
  // منو برای ابزاری باز است که موقعِ بازشدن روشن بوده؛ عوض‌شدنِ ابزار (کلیدِ میانبر) خودش آن را می‌بندد.
  const [menuFor, setMenuFor] = useState<ToolId | null>(null);
  const menuOpen = menuFor === activeTool;
  const [hinted, setHinted] = useState<{ slot: string; label: string; keys: string } | null>(null);
  const activeSlot = HB_TOOLBAR_SLOTS.find(({ tools }) => tools.includes(activeTool))!.id;
  // کنارِ هر دکمه فقط یک چیز: آن که باز است جای راهنما را می‌گیرد.
  const beside = menuOpen ? "more" : flyout ? activeSlot : null;

  /** ویژگی‌های مشترکِ همه‌ی دکمه‌ها: نام، کلید، و راهنمایی که با ماوس کنارش می‌آید. */
  const button = (slot: string, label: string, keys: string, onClick: () => void) =>
    ({
      type: "button",
      "data-slot": slot,
      "aria-label": label,
      onClick: () => {
        setHinted(null);
        onClick();
      },
      // لمس هم `pointerenter` می‌دهد، ولی راهنما آن‌جا روی کاری که کاربر همان لحظه کرده می‌مانْد.
      onPointerEnter: (event) => {
        if (event.pointerType === "mouse") setHinted({ slot, label, keys });
      },
      onPointerLeave: () => setHinted(null),
    }) satisfies ComponentProps<"button"> & { "data-slot": string };

  return (
    <div
      className="hb-toolbar hb-toolbar--vertical hb-overlay hb-overlay--center-start"
      role="toolbar"
      aria-label="ابزارها"
      aria-orientation="vertical"
    >
      <div className="hb-toolbar__card">
        {HB_TOOLBAR_SLOTS.map(({ id, labelKey, tools }) => {
          const active = id === activeSlot;
          const menu = id === "more";
          return (
            <button
              key={id}
              {...button(id, t(labelKey), menu ? "" : KEY_OF[tools[0]], () => {
                if (menu) setMenuFor(menuOpen ? null : activeTool);
                else onSelectTool(tools[0]);
              })}
              className={`hb-tool${active || (menu && menuOpen) ? " is-active" : ""}`}
              aria-pressed={active}
              {...(menu
                ? { "aria-haspopup": "menu", "aria-expanded": menuOpen }
                : { "aria-keyshortcuts": tools.map((tool) => KEY_OF[tool]).join(" ") })}
            >
              {toolIcon(active ? activeTool : menu ? "more" : tools[0])}
            </button>
          );
        })}
      </div>

      {history && (
        <div className="hb-toolbar__card">
          {(
            [
              ["undo", history.canUndo, history.onUndo, "Ctrl+Z"],
              ["redo", history.canRedo, history.onRedo, "Ctrl+Shift+Z"],
            ] as const satisfies readonly (readonly [ToolbarIconId, boolean, () => void, string])[]
          ).map(([id, enabled, run, keys]) => (
            <button
              key={id}
              {...button(id, t(`action.${id}`), keys, () => {
                if (enabled) run();
              })}
              className="hb-tool"
              // نه `disabled`: مرورگر فوکوسِ دکمه‌ی خاموش‌شده را رها می‌کند و Ctrl+Z ِ بعدی به بورد نمی‌رسد.
              aria-disabled={!enabled}
            >
              {toolIcon(id)}
            </button>
          ))}
        </div>
      )}

      {menuOpen ? (
        <Beside key="menu" slot="more" className="hb-toolbar__card">
          <MoreMenu
            activeTool={activeTool}
            onSelectTool={onSelectTool}
            onClose={() => setMenuFor(null)}
          />
        </Beside>
      ) : (
        flyout && (
          <Beside key={activeSlot} slot={activeSlot} className="hb-toolbar__card">
            {flyout}
          </Beside>
        )
      )}
      {hinted && hinted.slot !== beside && (
        <Beside
          key={`tip-${hinted.slot}`}
          slot={hinted.slot}
          className="hb-toolbar__tip"
          aria-hidden
        >
          {hinted.label}
          {hinted.keys && <kbd dir="ltr">{hinted.keys}</kbd>}
        </Beside>
      )}
    </div>
  );
}

/** کنارِ دکمه‌ی `slot` می‌نشیند: هم‌مرکز با آن، ولی از بالا و پایینِ خودِ نوار بیرون نمی‌زند، پس هرجا نوار جا دارد این هم دارد. */
function Beside({
  slot,
  className,
  ...rest
}: { slot: string } & Omit<ComponentProps<"div">, "slot">) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const box = ref.current!;
      const bar = box.parentElement!.getBoundingClientRect();
      const target = box
        .parentElement!.querySelector(`[data-slot="${slot}"]`)!
        .getBoundingClientRect();
      const centred = target.top + target.height / 2 - bar.top - box.offsetHeight / 2;
      const top = Math.max(0, Math.min(centred, bar.height - box.offsetHeight));
      box.style.insetBlockStart = `${top}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [slot]);
  return <div ref={ref} className={`hb-toolbar__beside ${className}`} {...rest} />;
}

/** ابزارهای کم‌مصرف. بازبودنش یعنی mount بودنش؛ فوکوس با بازشدن داخلش می‌آید و با هر جور بسته‌شدنی به دکمه برمی‌گردد. */
function MoreMenu({
  activeTool,
  onSelectTool,
  onClose,
}: {
  activeTool: ToolId;
  onSelectTool: (id: ToolId) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useLayoutEffect(() => {
    const menu = ref.current!;
    const opener = menu
      .closest(".hb-toolbar")!
      .querySelector<HTMLButtonElement>('[data-slot="more"]')!;
    const items = [...menu.querySelectorAll("button")];
    items[0]!.focus();

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      // کلیک روی خودِ دکمه را onClick ِ خودش می‌بندد؛ این‌جا بسته شود، همان کلیک دوباره بازش می‌کند.
      if (!menu.contains(target) && !opener.contains(target)) closeRef.current();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Tab") return closeRef.current();
      const step = { ArrowDown: 1, ArrowUp: -1, Escape: 0 }[event.key];
      if (step === undefined) return;
      // موتورِ بوم همین سه کلید را خودش هم می‌فهمد (جابه‌جاییِ عنصر، رها‌کردنِ انتخاب).
      event.preventDefault();
      event.stopPropagation();
      if (step === 0) return closeRef.current();
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(at + step + items.length) % items.length]!.focus();
    };
    document.addEventListener("pointerdown", onPointerDown, { capture: true });
    document.addEventListener("keydown", onKeyDown, { capture: true });
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, { capture: true });
      document.removeEventListener("keydown", onKeyDown, { capture: true });
      // فوکوسی که به body بیفتد از بورد بیرون است و Ctrl+Z ِ بعدی شنیده نمی‌شود.
      if (menu.contains(document.activeElement)) opener.focus();
    };
  }, []);

  return (
    <div ref={ref} className="hb-toolbar__menu" role="menu" aria-label={t("tool.more")}>
      {HB_TOOLBAR_SLOTS.find(({ id }) => id === "more")!.tools.map((id) => (
        <button
          key={id}
          type="button"
          role="menuitemradio"
          aria-checked={id === activeTool}
          className={`hb-toolbar__item${id === activeTool ? " is-active" : ""}`}
          onClick={() => {
            onClose();
            onSelectTool(id);
          }}
        >
          {toolIcon(id)}
          <span>{t(`tool.${id}`)}</span>
          <kbd>{KEY_OF[id]}</kbd>
        </button>
      ))}
    </div>
  );
}
