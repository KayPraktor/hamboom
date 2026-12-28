import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import { getKind, toExcalidraw } from "../elements/mapping";
import { createText } from "../elements/text";
import { createFontString, measureLineWidth } from "../text/measure";
import { HB_FRAME_DEFAULTS } from "../theme/defaults";
import { HB_FONT_NAME } from "../theme/tokens";

/** عنصر به همان شکلی که موتور نگه می‌دارد. */
export type ExportElement = ReturnType<ExcalidrawImperativeAPI["getSceneElements"]>[number];

export type ExportScope =
  | { kind: "board" }
  | { kind: "selection"; ids: readonly string[] }
  /** فقط داخلِ همین فریم، بریده روی لبه‌اش و بدونِ قاب و نامش. */
  | { kind: "frame"; id: string };

/** عنصرهایی که باید به موتور داده شوند، به ترتیبِ خودِ صحنه (ترتیب همان z است). */
export function elementsInScope(
  elements: readonly ExportElement[],
  scope: ExportScope,
): readonly ExportElement[] {
  if (scope.kind !== "selection") return elements;

  const picked = new Set(scope.ids);
  // عضوِ فریم پیش از متنِ مقید: استیکیِ داخلِ فریم هم متنِ خودش را لازم دارد.
  for (const element of elements) {
    if (element.frameId !== null && picked.has(element.frameId)) picked.add(element.id);
  }
  for (const element of elements) {
    const { containerId } = element as { containerId?: string | null };
    if (containerId && picked.has(containerId)) picked.add(element.id);
  }
  return elements.filter((element) => picked.has(element.id));
}

// همان عددهایی که موتور برای نامِ فریم به کار می‌بَرد (`FRAME_STYLE` در ۰٫۱۸٫۱).
const NAME_FONT_SIZE = 14;
const NAME_GAP = 3;
const NAME_COLOR = "#999999";

const measureName = (text: string) =>
  measureLineWidth(text, createFontString(NAME_FONT_SIZE, HB_FONT_NAME));

function shorten(text: string, maxWidth: number, measure: (text: string) => number): string {
  if (measure(text) <= maxWidth) return text;
  const letters = Array.from(text);
  while (letters.length > 0) {
    letters.pop();
    const candidate = `${letters.join("").trimEnd()}…`;
    if (measure(candidate) <= maxWidth) return candidate;
  }
  return "…";
}

/**
 * نامِ هر فریم به‌شکلِ یک متنِ معمولیِ بورد.
 *
 * موتور خودش هم این کار را می‌کند، ولی همیشه با Helvetica؛ یعنی نامِ فارسی در خروجی با فونتِ سیستمِ هر کس دیده
 * می‌شود. پس برچسبِ موتور خاموش می‌شود و این جایش می‌نشیند.
 */
export function frameNameLabels(
  elements: readonly ExportElement[],
  measure: (text: string) => number = measureName,
): ExportElement[] {
  return elements
    .filter((element) => getKind(element) === "frame")
    .map((frame) => {
      // نبودِ نام ⇒ همان برچسبی که خودِ بوم نشان می‌دهد.
      const name = (frame as { name?: string | null }).name ?? HB_FRAME_DEFAULTS.name;
      const text = shorten(name, frame.width, measure);
      const label = createText({
        x: frame.x,
        y: frame.y,
        text,
        fontSize: NAME_FONT_SIZE,
        color: NAME_COLOR,
        authorId: "",
      });
      return toExcalidraw({
        ...label,
        y: frame.y - NAME_GAP - label.height,
        width: measure(text),
      }) as unknown as ExportElement;
    });
}
