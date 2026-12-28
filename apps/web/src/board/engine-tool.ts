import type { ToolId } from "@hamboom/canvas-core";

import type { CanvasApi } from "./use-canvas-selection.ts";

/** ابزارِ موتور → دکمه‌ی نوارِ ما. */
const BUTTON_OF: Readonly<Record<string, ToolId>> = {
  selection: "select",
  hand: "hand",
  text: "text",
  rectangle: "shape",
  ellipse: "shape",
  diamond: "shape",
  arrow: "connector",
  line: "connector",
  frame: "frame",
  eraser: "eraser",
  laser: "laser",
};

/** ابزارهایی که خودِ هم‌بوم می‌سازد. زیرشان موتور روی «انتخاب» است و کلیکِ بوم به آن نمی‌رسد. */
const OURS: ReadonlySet<ToolId> = new Set(["sticky", "pen", "comment"]);

/** چیزِ انتخاب‌شده را رها می‌کند. موتور با ابزارهای خودش همین کار را می‌کند، ولی از ابزارهای ما خبر ندارد و شکلِ قبلی با دستگیره‌هایش می‌ماند. */
export function dropSelection(engine: CanvasApi): void {
  engine.updateScene({
    appState: { selectedElementIds: {}, selectedGroupIds: {} },
    captureUpdate: "NEVER",
  });
}

/**
 * کدام دکمه‌ی نوار باید روشن باشد، از روی دکمه‌ای که الان روشن است و ابزاری که موتور رویش است.
 *
 * موتور ابزارش را خودش هم عوض می‌کند: بعد از یک بار کشیدنِ شکل، کانکتور، فریم یا متن به «انتخاب» برمی‌گردد و میان‌برهای خودش را هم
 * دارد. نواری که این را نشنود دکمه‌ای را روشن نشان می‌دهد که دیگر کار نمی‌کند.
 *
 * `polygonInHand`: دکمه‌ی «شکل» گاهی ابزارِ موتور است و گاهی ابزارِ چندضلعیِ ما ([`board-shapes`](./board-shapes.ts)).
 */
export function toolShownFor(shown: ToolId, engineTool: string, polygonInHand = false): ToolId {
  if ((OURS.has(shown) || polygonInHand) && engineTool === "selection") return shown;
  return BUTTON_OF[engineTool] ?? shown;
}
