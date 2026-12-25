import { describe, expect, it } from "vitest";

import {
  contrastRatio,
  WCAG_AA_TEXT,
} from "../../../../packages/canvas-core/src/theme/contrast.ts";
import { colorForId, textColorForId } from "./presence-color.ts";

/** مبدلِ مستقلِ آزمون: خودِ رنگی را می‌سنجد که مرورگر می‌کشد، نه محاسبه‌ی کد را. */
function hexOf(hsl: string): string {
  const [h, s, l] = hsl.match(/\d+/g)!.map(Number) as [number, number, number];
  const chroma = (1 - Math.abs((2 * l) / 100 - 1)) * (s / 100);
  const second = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
  const base = l / 100 - chroma / 2;
  const [r, g, b] = [
    [chroma, second, 0],
    [second, chroma, 0],
    [0, chroma, second],
    [0, second, chroma],
    [second, 0, chroma],
    [chroma, 0, second],
  ][Math.floor(h / 60)]!;
  return `#${[r, g, b]
    .map((part) =>
      Math.round((part! + base) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

describe("رنگِ حضور", () => {
  it("★ عددِ روی سنجاق با رنگِ هر کاربری خواناست (WCAG AA)", () => {
    const ids = Array.from({ length: 20_000 }, (_, i) => `user-${i}`);
    const colors = new Map(ids.map((id) => [colorForId(id), textColorForId(id)]));
    expect(colors.size).toBe(360);
    const unreadable = [...colors].filter(
      ([background, text]) => contrastRatio(text, hexOf(background)) < WCAG_AA_TEXT,
    );
    expect(unreadable).toEqual([]);
  });
});
