import { HB_POLYGON_KINDS, type HbPolygonKind, type HbShapeKind } from "@hamboom/canvas-core";

import { dropSelection } from "./engine-tool.ts";
import type { CanvasApi } from "./use-canvas-selection.ts";

/** شکل‌هایی که از نوار برداشته می‌شوند. سه‌تای اول و «گوشه‌تیز» ابزارِ خودِ موتورند، بقیه را هم‌بوم می‌کشد. */
export type ShapeKind = HbShapeKind | "sharpRectangle" | HbPolygonKind;

export const isPolygonKind = (kind: ShapeKind): kind is HbPolygonKind =>
  (HB_POLYGON_KINDS as readonly ShapeKind[]).includes(kind);

/** گوشه‌ی گرد یا تیز در موتور مالِ ابزار نیست، تنظیمِ «شکلِ بعدی» است و خط و پیکان را هم عوض می‌کند. */
export function setCorners(engine: CanvasApi, currentItemRoundness: "sharp" | "round"): void {
  engine.updateScene({ appState: { currentItemRoundness }, captureUpdate: "NEVER" });
}

/** این شکل را به دستِ کاربر می‌دهد: ابزارِ خودِ موتور، یا ابزارِ چندضلعیِ ما. */
export function startShape(
  engine: CanvasApi,
  polygons: { activate(): void; deactivate(): void } | null,
  kind: ShapeKind,
): void {
  if (isPolygonKind(kind)) {
    dropSelection(engine);
    polygons?.activate();
    return;
  }
  polygons?.deactivate();
  const isSharp = kind === "sharpRectangle";
  // به همین ترتیب: `BoardPage` «تیز» را با هر ابزارِ دیگری برمی‌گردانَد.
  engine.setActiveTool({ type: isSharp ? "rectangle" : kind });
  setCorners(engine, isSharp ? "sharp" : "round");
}

/** کدام شکل در دستِ موتور است؛ `null` یعنی هیچ‌کدام (چندضلعی را هم نمی‌داند). */
export function shapeInHand(state: {
  activeTool: { type: string };
  currentItemRoundness: string;
}): ShapeKind | null {
  const { type } = state.activeTool;
  if (type === "rectangle" && state.currentItemRoundness === "sharp") return "sharpRectangle";
  return type === "rectangle" || type === "ellipse" || type === "diamond" ? type : null;
}
