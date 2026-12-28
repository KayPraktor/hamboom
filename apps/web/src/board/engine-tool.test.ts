import type { ToolId } from "@hamboom/canvas-core";
import { describe, expect, it } from "vitest";

import { toolShownFor } from "./engine-tool.ts";

/** دکمه‌هایی که پشتشان خودِ موتور کار می‌کند، و «تصویر» که فقط یک پنجره باز می‌کند. */
const FOLLOWS: readonly ToolId[] = [
  "select",
  "hand",
  "text",
  "shape",
  "connector",
  "frame",
  "eraser",
  "laser",
  "image",
];

describe("دکمه‌ی روشنِ نوار ابزار", () => {
  // ★ خودِ باگ: موتور بعد از یک بار کشیدن به «انتخاب» برمی‌گردد. دکمه روشن می‌ماند و کشیدنِ بعدی هیچ چیز نمی‌ساخت.
  it.each<ToolId>(["shape", "connector", "frame", "text"])(
    "بعد از یک بار کشیدن با %s، «انتخاب» روشن می‌شود",
    (shown) => {
      expect(toolShownFor(shown, "selection")).toBe("select");
    },
  );

  it.each<[string, ToolId]>([
    ["selection", "select"],
    ["hand", "hand"],
    ["text", "text"],
    ["rectangle", "shape"],
    ["ellipse", "shape"],
    ["diamond", "shape"],
    ["arrow", "connector"],
    ["line", "connector"],
    ["frame", "frame"],
    ["eraser", "eraser"],
    ["laser", "laser"],
  ])("موتور روی %s یعنی دکمه‌ی %s، هر دکمه‌ای که پیش از آن روشن بوده", (engineTool, expected) => {
    const shown = FOLLOWS.map((before) => toolShownFor(before, engineTool));
    expect(new Set(shown)).toEqual(new Set([expected]));
  });

  // این سه را خودِ هم‌بوم می‌سازد و موتور زیرشان روی «انتخاب» است.
  it.each<ToolId>(["sticky", "pen", "comment"])("%s روشن می‌مانَد", (shown) => {
    expect(toolShownFor(shown, "selection")).toBe(shown);
  });

  // مثلث و ستاره را هم هم‌بوم می‌کشد؛ بدونِ این، دکمه‌ی «شکل» همان لحظه‌ی انتخاب خاموش می‌شد.
  it("شکل روشن می‌مانَد تا وقتی چندضلعی در دست است", () => {
    expect(toolShownFor("shape", "selection", true)).toBe("shape");
    expect(toolShownFor("shape", "hand", true)).toBe("hand");
  });

  // مثلاً O (بیضی) که فقط موتور می‌شناسد: بدونِ این، استیکی روشن می‌مانْد و کلیکِ بعدی هم استیکی می‌گذاشت.
  it.each<ToolId>(["sticky", "pen", "comment"])(
    "%s خاموش می‌شود وقتی موتور سراغِ ابزارِ دیگری می‌رود",
    (shown) => {
      expect(toolShownFor(shown, "ellipse")).toBe("shape");
      expect(toolShownFor(shown, "eraser")).toBe("eraser");
    },
  );

  it("ابزاری که در نوارِ ما نیست دکمه را عوض نمی‌کند", () => {
    expect(toolShownFor("shape", "freedraw")).toBe("shape");
  });
});
