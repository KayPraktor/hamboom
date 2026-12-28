import { createPolygon, createShape, createText, type HbPolygonKind } from "@hamboom/canvas-core";
import type { HbElement, HbTextElement } from "@hamboom/shared-types";
import { describe, expect, it, vi } from "vitest";

import { dropEmptyPairs, polygonAt, settleText, textIn, writeInto } from "./polygon-text.ts";

// خودِ پکیج موتور را هم بار می‌کند که در jsdom بالا نمی‌آید؛ این‌ها همان سازنده‌های واقعی‌اند.
vi.mock("@hamboom/canvas-core", async () => ({
  ...(await import("../../../../packages/canvas-core/src/elements/factory.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/mapping.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/shape.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/polygon.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/text.ts")),
}));

/** شکلی ۲۰۰ در ۱۲۰ که گوشه‌ی بالا-چپش (۱۰۰، ۱۰۰) است. */
const polygon = (kind: HbPolygonKind = "hexagon", more: object = {}) =>
  ({
    ...createPolygon({
      polygon: kind,
      authorId: "u1",
      x: 100,
      y: 100,
      width: 200,
      height: 120,
      strokeColor: "#1e1e1e",
    }),
    id: "p",
    ...more,
  }) as HbElement;
/** نوشته‌ی خالی‌ای که موتور همین حالا با دوبار کلیک باز کرده. */
const typed = (more: object = {}) =>
  ({
    ...createText({ authorId: "u1", x: 180, y: 150 }),
    id: "t",
    height: 25,
    ...more,
  }) as HbElement;
const box = (more: object = {}) =>
  ({
    ...createShape({ authorId: "u1", x: 100, y: 100, shape: "rectangle", width: 200, height: 120 })
      .shape,
    id: "b",
    ...more,
  }) as HbElement;
const get = (elements: readonly HbElement[], id: string) =>
  elements.find((element) => element.id === id) as HbTextElement;
const middle = ({ x, y, width, height }: HbElement) => [x + width / 2, y + height / 2];

describe("شکلی که زیرِ این نقطه است", () => {
  it("داخلِ خودِ شکل، نه داخلِ کادرش", () => {
    const all = [polygon("triangle")];
    expect(polygonAt(all, 200, 180)?.id).toBe("p");
    expect(polygonAt(all, 110, 105)).toBeUndefined();
    expect(polygonAt([polygon("triangle", { isDeleted: true })], 200, 180)).toBeUndefined();
    expect(polygonAt([polygon("triangle", { locked: true })], 200, 180)).toBeUndefined();
  });

  it("★ چرخیده هم همان است که دیده می‌شود", () => {
    const tall = [polygon("hexagon", { angle: Math.PI / 2 })];
    expect(polygonAt(tall, 200, 80)?.id).toBe("p");
    expect(polygonAt(tall, 120, 160)).toBeUndefined();
  });

  it("★ چیزی که رویش را پوشانده نوبت را می‌گیرد؛ فریم و نوشته‌ی خودش نه", () => {
    expect(polygonAt([polygon(), box()], 200, 160)).toBeUndefined();
    expect(polygonAt([box(), polygon()], 200, 160)?.id).toBe("p");
    const written = writeInto(
      [polygon(), typed({ text: "سلام", originalText: "سلام" })],
      "t",
      "p",
      "g",
    );
    expect(polygonAt(written, 200, 160)?.id).toBe("p");
  });
});

describe("نوشتن داخلِ شکل", () => {
  it.each<[HbPolygonKind, number, number]>([
    ["hexagon", 200, 160],
    // وسطِ مثلث جایی است که مثلث پهن است، نه وسطِ کادرش.
    ["triangle", 200, 180],
    ["parallelogram", 200, 160],
  ])("★ نوشته وسطِ %s می‌آید و با آن یک چیز می‌شود", (kind, x, y) => {
    const all = writeInto([polygon(kind), typed()], "t", "p", "g");
    const [shape, text] = [get(all, "p"), get(all, "t")];
    expect(middle(text)[0]).toBeCloseTo(x);
    expect(middle(text)[1]).toBeCloseTo(y);
    expect(text.textAlign).toBe("center");
    // پهنا ثابت است تا سطرها داخلِ شکل بشکنند، نه بیرون بزنند.
    expect(text.autoResize).toBe(false);
    expect(text.width).toBeGreaterThan(60);
    expect(text.width).toBeLessThan(200);
    expect(text.groupIds).toEqual(["g"]);
    expect(shape.groupIds).toEqual(["g"]);
    expect(textIn(all, shape)?.id).toBe("t");
    expect(shape.version).toBeGreaterThan(polygon(kind).version);
  });

  it("گروه و فریمِ قبلیِ شکل سرِ جایش می‌مانَد", () => {
    const all = writeInto(
      [polygon("star", { groupIds: ["old"], frameId: "f" }), typed()],
      "t",
      "p",
      "g",
    );
    expect(get(all, "p").groupIds).toEqual(["g", "old"]);
    expect(get(all, "t")).toMatchObject({ groupIds: ["g", "old"], frameId: "f" });
  });

  it("★ متن و مثلثی که خودِ کاربر گروه کرده برچسبِ هم نیستند", () => {
    const all = [polygon("triangle", { groupIds: ["g"] }), typed({ groupIds: ["g"] })];
    expect(textIn(all, all[0]!)).toBeUndefined();
  });

  it("★ سطرِ تازه که آمد دوباره وسط می‌رود؛ وقتی وسط است همان آرایه برمی‌گردد", () => {
    const all = writeInto([polygon(), typed()], "t", "p", "g");
    expect(settleText(all, "t")).toBe(all);
    const grown = all.map((element) => (element.id === "t" ? { ...element, height: 75 } : element));
    const settled = settleText(grown, "t");
    expect(middle(get(settled, "t"))[1]).toBeCloseTo(160);
    expect(get(settled, "t").version).toBeGreaterThan(get(all, "t").version);
  });

  it("نوشته‌ی شکلِ چرخیده هم با آن می‌چرخد", () => {
    const all = writeInto([polygon("triangle", { angle: Math.PI }), typed()], "t", "p", "g");
    expect(get(all, "t").angle).toBe(Math.PI);
    // وارونه: پهنای مثلث حالا بالاست.
    expect(middle(get(all, "t"))[1]).toBeCloseTo(140);
  });

  it("★ اگر چیزی نوشته نشد شکل دوباره تنهاست", () => {
    const all = writeInto([polygon("star", { groupIds: ["old"] }), typed()], "t", "p", "g");
    const emptied = all.map((element) =>
      element.id === "t" ? { ...element, isDeleted: true } : element,
    );
    expect(get(dropEmptyPairs(emptied, "g"), "p").groupIds).toEqual(["old"]);
    expect(dropEmptyPairs(all, "g")).toBe(all);
  });
});
