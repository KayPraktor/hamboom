import { describe, expect, it, vi } from "vitest";

import { shapeInHand, type ShapeKind, startShape } from "./board-shapes.ts";
import type { CanvasApi } from "./use-canvas-selection.ts";

// خودِ پکیج موتور را هم بار می‌کند که در jsdom بالا نمی‌آید؛ این همان فهرستِ واقعیِ چندضلعی‌هاست.
vi.mock(
  "@hamboom/canvas-core",
  () => import("../../../../packages/canvas-core/src/elements/polygon.ts"),
);

function pick(kind: ShapeKind) {
  const engine = { updateScene: vi.fn(), setActiveTool: vi.fn() };
  const polygons = { activate: vi.fn(), deactivate: vi.fn() };
  startShape(engine as unknown as CanvasApi, polygons, kind);
  return { engine, polygons };
}

describe("برداشتنِ یک شکل از نوار", () => {
  it.each<[ShapeKind, string, "sharp" | "round"]>([
    ["rectangle", "rectangle", "round"],
    ["sharpRectangle", "rectangle", "sharp"],
    ["ellipse", "ellipse", "round"],
    ["diamond", "diamond", "round"],
  ])("%s ابزارِ %sِ خودِ موتور است، با گوشه‌ی %s", (kind, type, currentItemRoundness) => {
    const { engine, polygons } = pick(kind);
    expect(engine.setActiveTool).toHaveBeenCalledExactlyOnceWith({ type });
    expect(engine.updateScene).toHaveBeenCalledExactlyOnceWith({
      appState: { currentItemRoundness },
      captureUpdate: "NEVER",
    });
    // وگرنه بعد از مثلث، کشیدنِ بیضی باز مثلث می‌ساخت.
    expect(polygons.deactivate).toHaveBeenCalled();
    expect(polygons.activate).not.toHaveBeenCalled();
  });

  it.each<ShapeKind>(["triangle", "parallelogram", "hexagon", "star"])(
    "%s را هم‌بوم می‌کشد",
    (kind) => {
      const { engine, polygons } = pick(kind);
      expect(polygons.activate).toHaveBeenCalledOnce();
      expect(engine.setActiveTool).not.toHaveBeenCalled();
      // موتور برای شکل‌های خودش این کار را خودش می‌کند.
      expect(engine.updateScene).toHaveBeenCalledExactlyOnceWith({
        appState: { selectedElementIds: {}, selectedGroupIds: {} },
        captureUpdate: "NEVER",
      });
    },
  );
});

describe("شکلی که در دستِ موتور است", () => {
  it.each([
    ["rectangle", "round", "rectangle"],
    ["rectangle", "sharp", "sharpRectangle"],
    ["ellipse", "round", "ellipse"],
    ["diamond", "round", "diamond"],
    ["arrow", "round", null],
    ["selection", "round", null],
  ] as const)("ابزارِ %s با گوشه‌ی %s: %s", (type, currentItemRoundness, expected) => {
    expect(shapeInHand({ activeTool: { type }, currentItemRoundness })).toBe(expected);
  });
});
