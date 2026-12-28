import { HB_STICKY_PALETTE, HB_TYPO } from "@hamboom/canvas-core";
import { formatNumber, t } from "@hamboom/i18n";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { FILL_COLORS, NO_FILL } from "./board-colors.ts";
import { Floating } from "./Floating.tsx";
import { choice, colors, icon, inkColors, stroke, widths } from "./picker-parts.tsx";
import { type Edges, isInSight, placeNear, type Size } from "./place-box.ts";
import type { Dash, SelectionLook, StyleChange } from "./selection-style.ts";

export interface SelectionBarProps {
  look: SelectionLook;
  /** کادرِ انتخاب، پیکسل. */
  target: Edges;
  paneSize: () => Size;
  /** جای کنترل‌های شناورِ دیگر. */
  insets: Edges;
  onChange: (change: StyleChange) => void;
  onUnlock: () => void;
  onMore: (at: { x: number; y: number }) => void;
}

type Picker = "sticky" | "fill" | "line" | "textColor" | "textSize";

const LABELS: Record<Picker, string> = {
  sticky: "رنگِ استیکی",
  fill: "رنگِ زمینه",
  line: "خط",
  textColor: "رنگِ نوشته",
  textSize: "اندازه‌ی نوشته",
};
const DASHES: { value: Dash; name: string; pattern?: string }[] = [
  { value: "solid", name: "ممتد" },
  { value: "dashed", name: "خط‌چین", pattern: "5 4" },
  { value: "dotted", name: "نقطه‌چین", pattern: "0.1 4" },
];

/** فاصله از چیزِ انتخاب‌شده؛ دستگیره‌ی چرخاندنِ موتور هم باید دیده شود. */
const GAP = 28;
/** فاصله‌ی انتخابگر از نوار، و از پایینِ صفحه: گذراست، پس روی کنترلِ زوم می‌تواند بیفتد ولی زیرِ خوشه‌ی عنوان نه. */
const PICKER_MARGIN = 8;

/**
 * نوارِ کوچکِ بالای چیزِ انتخاب‌شده. فقط دکمه‌ای را نشان می‌دهد که همه‌ی انتخاب‌شده‌ها دارند ([`selection-style`](./selection-style.ts)).
 */
export function SelectionBar({
  look,
  target,
  paneSize,
  insets,
  onChange,
  onUnlock,
  onMore,
}: SelectionBarProps) {
  const [open, setOpen] = useState<Picker | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open === null) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current!.contains(event.target as Node)) setOpen(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // موتور با همین کلید انتخاب را رها می‌کند و پنل‌ها بسته می‌شوند؛ یک Esc فقط همین را می‌بندد.
      event.preventDefault();
      event.stopPropagation();
      setOpen(null);
    };
    document.addEventListener("pointerdown", onPointerDown, { capture: true });
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, { capture: true });
      window.removeEventListener("keydown", onKeyDown, { capture: true });
    };
  }, [open]);

  const opener = (picker: Picker, icon: ReactNode) => (
    <button
      type="button"
      className={`hb-tool${open === picker ? " is-active" : ""}`}
      data-picker={picker}
      title={LABELS[picker]}
      aria-label={LABELS[picker]}
      aria-expanded={open === picker}
      onClick={() => setOpen(open === picker ? null : picker)}
    >
      {icon}
    </button>
  );
  function picker(): ReactNode {
    if (open === "sticky" && look.sticky !== undefined) {
      const current = HB_STICKY_PALETTE.find(({ key }) => key === look.sticky);
      return colors(
        LABELS.sticky,
        HB_STICKY_PALETTE.map(({ nameFa, bg }) => ({ name: nameFa, value: bg })),
        current?.bg ?? null,
        (value) =>
          onChange({
            kind: "sticky",
            palette: HB_STICKY_PALETTE.find(({ bg }) => bg === value)!.key,
          }),
      );
    }
    if (open === "fill" && look.fill !== undefined) {
      return colors(LABELS.fill, FILL_COLORS, look.fill, (color) =>
        onChange({ kind: "fill", color }),
      );
    }
    if (open === "textColor" && look.text?.color !== undefined) {
      return inkColors(LABELS.textColor, look.text.color, (color) =>
        onChange({ kind: "textColor", color }),
      );
    }
    if (open === "textSize" && look.text) {
      const { size } = look.text;
      return (
        <div className="board-choices" role="group" aria-label={LABELS.textSize}>
          {HB_TYPO.fontSizes.map((value) =>
            choice(formatNumber(value), formatNumber(value), size === value, () =>
              onChange({ kind: "textSize", size: value }),
            ),
          )}
        </div>
      );
    }
    if (open === "line" && look.line) {
      const { color, width, dash } = look.line;
      return (
        <div className="board-line-picker">
          {inkColors("رنگِ خط", color, (strokeColor) =>
            onChange({ kind: "line", patch: { strokeColor } }),
          )}
          <div className="board-line-picker__kinds">
            {widths("ضخامتِ خط", width, (strokeWidth) =>
              onChange({ kind: "line", patch: { strokeWidth } }),
            )}
            {dash !== undefined && (
              <div className="board-choices" role="group" aria-label="نوعِ خط">
                {DASHES.map(({ value, name, pattern }) =>
                  choice(name, stroke(2, pattern), dash === value, () =>
                    onChange({ kind: "line", patch: { strokeStyle: value } }),
                  ),
                )}
              </div>
            )}
          </div>
        </div>
      );
    }
    return null;
  }

  const shown = picker();
  const stickyBg = HB_STICKY_PALETTE.find(({ key }) => key === look.sticky)?.bg;

  return (
    <div
      ref={rootRef}
      className="board-floats"
      // فوکوس روی بوم می‌مانَد، وگرنه Delete و Ctrl+Z ِ بعد از کلیک به بوم نمی‌رسد.
      onMouseDown={(event) => event.preventDefault()}
    >
      <Floating
        className="board-selection-bar"
        role="toolbar"
        aria-label="ظاهرِ انتخاب"
        place={(size) =>
          isInSight(target, paneSize()) ? placeNear(target, size, paneSize(), insets, GAP) : null
        }
      >
        {look.locked ? (
          <button
            type="button"
            className="hb-tool"
            title={t("action.unlock")}
            aria-label={t("action.unlock")}
            onClick={onUnlock}
          >
            {LOCK_ICON}
          </button>
        ) : (
          <>
            {look.sticky !== undefined && opener("sticky", chip(stickyBg ?? null))}
            {look.fill !== undefined && opener("fill", chip(look.fill))}
            {look.line && opener("line", ring(look.line.color))}
            {look.text?.color !== undefined && opener("textColor", letter(look.text.color))}
            {look.text &&
              opener(
                "textSize",
                <span className="board-selection-bar__size">
                  {look.text.size === null ? "—" : formatNumber(look.text.size)}
                </span>,
              )}
            <button
              type="button"
              className="hb-tool"
              title="گزینه‌های بیشتر"
              aria-label="گزینه‌های بیشتر"
              aria-haspopup="menu"
              onClick={(event) => {
                setOpen(null);
                const layer = rootRef.current!.getBoundingClientRect();
                const button = event.currentTarget.getBoundingClientRect();
                onMore({ x: button.right - layer.left, y: button.bottom + 8 - layer.top });
              }}
            >
              {MORE_ICON}
            </button>
          </>
        )}
      </Floating>
      {shown !== null && (
        <Floating
          key={open}
          className="board-picker"
          place={(size, box) => {
            const layer = box.parentElement!.getBoundingClientRect();
            const bar = box.previousElementSibling!.getBoundingClientRect();
            const button = box
              .previousElementSibling!.querySelector(`[data-picker="${open}"]`)!
              .getBoundingClientRect();
            return placeNear(
              {
                left: button.left - layer.left,
                right: button.right - layer.left,
                top: bar.top - layer.top,
                bottom: bar.bottom - layer.top,
              },
              size,
              paneSize(),
              { ...insets, bottom: PICKER_MARGIN },
              PICKER_MARGIN,
            );
          }}
        >
          {shown}
        </Floating>
      )}
    </div>
  );
}

const MORE_ICON = icon(<path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth="2.6" />);
const LOCK_ICON = icon(
  <>
    <rect x="5.5" y="11" width="13" height="8.5" rx="2" />
    <path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
  </>,
);

const tone = (color: string | null) =>
  color === null ? " is-mixed" : color === NO_FILL ? " is-none" : "";
const fill = (color: string | null) =>
  color === null || color === NO_FILL ? undefined : { background: color };

const chip = (color: string | null) => (
  <span className={`board-chip${tone(color)}`} style={fill(color)} />
);
const ring = (color: string | null) => (
  <span className={`board-chip board-chip--ring${tone(color)}`} style={fill(color)} />
);
const letter = (color: string | null) => (
  <span className="board-chip-letter">
    آ
    <span className={`board-chip-letter__ink${tone(color)}`} style={fill(color)} />
  </span>
);
