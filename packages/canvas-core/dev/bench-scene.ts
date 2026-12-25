import { createShape, createSticky, createText, toExcalidraw } from "@hamboom/canvas-core";

/** ~`target` عنصرِ صحنه بساز — ترکیبِ استیکی/شکل/متن برای بارِ رندرِ واقع‌گرایانه. */
export function buildScene(target: number): unknown[] {
  const els: unknown[] = [];
  const cols = Math.ceil(Math.sqrt(target));
  const GX = 200;
  const GY = 150;
  let i = 0;
  while (els.length < target) {
    const x = (i % cols) * GX - (cols * GX) / 2;
    const y = Math.floor(i / cols) * GY - 500;
    const kind = i % 4;
    if (kind === 0) {
      createSticky({ x, y, text: `یادداشت ${i}`, authorId: "bench" }).elements.forEach((e) =>
        els.push(toExcalidraw(e)),
      );
    } else if (kind === 1) {
      createShape({
        shape: "rectangle",
        x,
        y,
        width: 140,
        height: 90,
        text: `کارت ${i}`,
        authorId: "bench",
      }).elements.forEach((e) => els.push(toExcalidraw(e)));
    } else if (kind === 2) {
      createShape({
        shape: "ellipse",
        x,
        y,
        width: 110,
        height: 110,
        authorId: "bench",
      }).elements.forEach((e) => els.push(toExcalidraw(e)));
    } else {
      els.push(toExcalidraw(createText({ x, y, text: `متنِ آزاد ${i}`, authorId: "bench" })));
    }
    i++;
  }
  return els;
}
