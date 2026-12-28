import type { HbTextElement } from "@hamboom/shared-types";
import { describe, expect, it, vi } from "vitest";

import { layoutText } from "./text-layout.ts";

// اندازه‌گیریِ واقعی بومِ مرورگر می‌خواهد و در E2E سنجیده می‌شود؛ این‌جا هر حرف به اندازه‌ی فونت پهن است و هر سطر دو برابرش بلند.
vi.mock("@hamboom/canvas-core", () => ({
  convertToExcalidrawElements: ([skeleton]: [unknown]) => {
    const { label, ...box } = skeleton as {
      label?: { text: string; fontSize: number };
      width: number;
      height: number;
    };
    const source = label ?? (skeleton as unknown as { text: string; fontSize: number });
    const measured = {
      type: "text",
      x: 11,
      y: 22,
      text: `«${source.text}»`,
      width: source.text.length * source.fontSize,
      height: source.fontSize * 2,
    };
    return label
      ? [{ ...box, height: Math.max(box.height, measured.height) }, measured]
      : [measured];
  },
}));

const label = {
  type: "text",
  text: "یک\nدو",
  originalText: "یک دو",
  fontSize: 40,
  autoResize: true,
  textAlign: "right",
  x: 300,
  y: 100,
  width: 100,
  height: 40,
} as HbTextElement;

describe("چیدنِ دوباره‌ی نوشته با اندازه‌ی تازه", () => {
  it.each([
    // پهنای تازه ۵×۴۰=۲۰۰ است، صد تا بیشتر از قبل.
    ["right", 200],
    ["center", 250],
    ["left", 300],
  ] as const)("★ متنِ آزادِ %s: لبه‌ای که متن به آن چسبیده تکان نمی‌خورد", (textAlign, x) => {
    const { text, container } = layoutText({ ...label, textAlign }, undefined);
    expect(text).toEqual({ x, y: 80, width: 200, height: 80 });
    expect(container).toBeUndefined();
  });

  it("★ متنی که کاربر پهنایش را گذاشته: پهنا و جایش می‌مانَد و سطرها دوباره می‌شکند", () => {
    const { text } = layoutText({ ...label, autoResize: false }, undefined);
    expect(text).toEqual({ text: "«یک دو»", height: 80 });
  });

  it("داخلِ شکل: جای متن را موتور می‌گوید و شکل اگر لازم شد بلندتر می‌شود", () => {
    const box = { type: "rectangle", width: 90, height: 50 } as never;
    expect(layoutText(label, box)).toEqual({
      text: { text: "«یک دو»", x: 11, y: 22, width: 200, height: 80 },
      container: { width: 90, height: 80 },
    });
  });

  it("★ نوشته‌ی روی پیکان: اندازه‌ی خودِ پیکان دست نمی‌خورد", () => {
    const arrow = { type: "arrow", width: 90, height: 50 } as never;
    expect(layoutText(label, arrow)).not.toHaveProperty("container");
  });
});
