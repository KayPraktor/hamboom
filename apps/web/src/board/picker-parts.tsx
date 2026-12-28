import { type HbPen } from "@hamboom/canvas-core";
import type { ReactNode } from "react";

import { type BoardColor, INK_COLORS, NO_FILL, sameColor } from "./board-colors.ts";

/** تکه‌های مشترکِ انتخابگرِ کنارِ نوار ابزار و نوارِ چیزِ انتخاب‌شده. */

/** ضخامتِ خط و قلم؛ یکی‌اند تا نوارِ انتخاب ضخامتِ استروکی را که همین الان کشیده شده بشناسد. */
export const LINE_WIDTHS: readonly { value: HbPen["width"]; name: string }[] = [
  { value: 1, name: "نازک" },
  { value: 2, name: "متوسط" },
  { value: 4, name: "کلفت" },
];

export function icon(drawing: ReactNode): ReactNode {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {drawing}
    </svg>
  );
}

/** نمونه‌ی خط برای دکمه‌ی ضخامت و نوعِ خط. */
export const stroke = (width: number, pattern?: string) =>
  icon(<path d="M4 12h16" strokeWidth={width} strokeDasharray={pattern} />);

/** همان دکمه‌ی خودِ نوار ابزار (`hb-tool`)، با حالتِ روشن و خاموش. */
export function choice(
  name: string,
  content: ReactNode,
  on: boolean,
  onPick: () => void,
): ReactNode {
  return (
    <button
      key={name}
      type="button"
      className={`hb-tool${on ? " is-active" : ""}`}
      title={name}
      aria-label={name}
      aria-pressed={on}
      onClick={onPick}
    >
      {content}
    </button>
  );
}

export function widths(
  label: string,
  current: number | null,
  onPick: (value: number) => void,
): ReactNode {
  return (
    <div className="board-choices" role="group" aria-label={label}>
      {LINE_WIDTHS.map(({ value, name }) =>
        choice(name, stroke(value * 1.25), current === value, () => onPick(value)),
      )}
    </div>
  );
}

export function colors(
  label: string,
  choices: readonly BoardColor[],
  current: string | null,
  onPick: (value: string) => void,
  className = "board-palette board-palette--wide",
): ReactNode {
  return (
    <div className={className} role="group" aria-label={label}>
      {choices.map(({ name, value }) => (
        <button
          key={value}
          type="button"
          className={`board-swatch${value === NO_FILL ? " board-swatch--none" : ""}`}
          style={value === NO_FILL ? undefined : { background: value }}
          title={name}
          aria-label={name}
          aria-pressed={sameColor(current, value)}
          onClick={() => onPick(value)}
        />
      ))}
    </div>
  );
}

export const inkColors = (
  label: string,
  current: string | null,
  onPick: (value: string) => void,
  className?: string,
) => colors(label, INK_COLORS, current, onPick, className);
