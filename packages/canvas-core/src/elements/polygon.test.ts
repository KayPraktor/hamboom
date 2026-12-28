import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import { hbElement } from "@hamboom/shared-types";
import { describe, expect, it } from "vitest";

import { fromExcalidraw, getKind, isPolygon, toExcalidraw } from "./mapping";
import { createPolygon, HB_POLYGON_KINDS, polygonPath } from "./polygon";
import { createShape } from "./shape";

const BOX = { x: 40, y: -20, width: 160, height: 100 };
const style = { authorId: "u_1", strokeColor: "#1e1e1e" };

describe.each(HB_POLYGON_KINDS)("چندضلعی — %s", (polygon) => {
  const path = polygonPath(polygon, BOX);
  const element = createPolygon({ polygon, ...BOX, ...style });

  it("کلِ جعبه‌ای را که کاربر کشیده پر می‌کند و به نقطه‌ی اول برمی‌گردد", () => {
    const xs = path.map(([x]) => x);
    const ys = path.map(([, y]) => y);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([40, 200]);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([-20, 80]);
    expect(path.at(-1)).toEqual(path[0]);
  });

  it("از قرارداد رد می‌شود و برای محصول «شکل» است", () => {
    expect(() => hbElement.parse(element)).not.toThrow();
    expect(getKind(element)).toBe("shape");
  });

  it("★ نقطه‌هایش همان مسیرند، نسبت به نقطه‌ی اول", () => {
    const { x, y, points, width, height } = element;
    expect(points[0]).toEqual([0, 0]);
    points.forEach(([dx, dy], at) => {
      expect(x + dx).toBeCloseTo(path[at]![0], 6);
      expect(y + dy).toBeCloseTo(path[at]![1], 6);
    });
    expect([width, height]).toEqual([160, 100]);
  });

  it("خطِ صاف و گوشه‌ی تیز دارد", () => {
    expect(element.roughness).toBe(0);
    expect(element.roundness).toBeNull();
  });

  it("★ بعد از رفت و برگشت به موتور هم چندضلعی است", () => {
    expect(isPolygon(fromExcalidraw(toExcalidraw(element)))).toBe(true);
  });
});

describe("isPolygon — چه چیزی چندضلعی نیست", () => {
  const line = (points: [number, number][], type: "line" | "arrow" = "line") =>
    fromExcalidraw(
      convertToExcalidrawElements([{ type, x: 0, y: 0, points } as never])[0] as never,
    );

  it("خطِ ساده، خطِ شکسته‌ی باز، و خطی که روی خودش برگشته", () => {
    const open: [number, number][][] = [
      [
        [0, 0],
        [90, 40],
      ],
      [
        [0, 0],
        [90, 0],
        [90, 60],
        [0, 60],
      ],
      [
        [0, 0],
        [90, 40],
        [0, 0],
      ],
    ];
    expect(open.map((points) => isPolygon(line(points)))).toEqual([false, false, false]);
  });

  it("پیکانِ بسته و شکل‌های خودِ موتور", () => {
    const loop: [number, number][] = [
      [0, 0],
      [90, 0],
      [90, 60],
      [0, 0],
    ];
    expect(isPolygon(line(loop, "arrow"))).toBe(false);
    expect(isPolygon(line(loop))).toBe(true);
    const { shape } = createShape({ shape: "rectangle", x: 0, y: 0, authorId: "u_1" });
    expect(isPolygon(shape)).toBe(false);
  });
});
