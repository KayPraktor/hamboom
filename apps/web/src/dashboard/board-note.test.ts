import { describe, expect, it } from "vitest";

import { NOTE_TONES, noteLetter, noteTone } from "./board-note.ts";

describe("یادداشتِ بوردِ بی‌تصویر", () => {
  it("رنگش از شناسه می‌آید: هر بار همان، و میانِ بوردها پخش", () => {
    const ids = Array.from({ length: 300 }, () => crypto.randomUUID());
    expect(ids.map(noteTone)).toEqual(ids.map(noteTone));
    const counts = new Map<number, number>();
    for (const tone of ids.map(noteTone)) counts.set(tone, (counts.get(tone) ?? 0) + 1);
    expect([...counts.keys()].sort()).toEqual(Array.from({ length: NOTE_TONES }, (_, i) => i));
    // پخشِ یکنواخت ۵۰ تا از هر رنگ است؛ نصفِ آن هم یعنی یک رنگ غالب نشده.
    expect(Math.min(...counts.values())).toBeGreaterThan(25);
  });

  it("حرفِ اولِ نام را نشان می‌دهد، حتی اگر نویسه‌ی چندبایتی باشد", () => {
    expect(noteLetter("  نقشه‌ی راه")).toBe("ن");
    expect(noteLetter("🚀 پرتاب")).toBe("🚀");
    expect(noteLetter("   ")).toBe("ب");
  });
});
