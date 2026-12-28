import type { HbLinearElement } from "@hamboom/shared-types";

import { buildBaseElement, resolveSeed, type ElementSeedOptions } from "./factory";

/**
 * شکل‌هایی که موتور ندارد: مثلث، متوازی‌الاضلاع، شش‌ضلعی و ستاره.
 *
 * هر کدام یک **خطِ بسته**‌اند (`line` با اول و آخرِ یکی)، چون موتور جز مستطیل، بیضی و لوزی شکلی ندارد و قراردادِ سند هم نوعِ تازه
 * نمی‌خواهد. موتور خطِ بسته را پُر می‌کند و مثلِ شکل بزرگ و کوچک؛ ولی متنِ داخل و چسبیدنِ پیکان را فقط برای همان سه شکلِ خودش دارد.
 * اینکه عنصری چندضلعی است از خودِ نقطه‌هایش معلوم می‌شود ({@link isPolygon} در `mapping.ts`)، نه از یک نشانه‌ی جدا.
 */
const CORNERS = {
  triangle: [
    [0.5, 0],
    [1, 1],
    [0, 1],
  ],
  parallelogram: [
    [0.22, 0],
    [1, 0],
    [0.78, 1],
    [0, 1],
  ],
  hexagon: [
    [0.25, 0],
    [0.75, 0],
    [1, 0.5],
    [0.75, 1],
    [0.25, 1],
    [0, 0.5],
  ],
  // ستاره‌ی پنج‌پرِ منتظم، کشیده تا لبه‌های جعبه.
  star: [
    [0.5, 0],
    [0.618, 0.382],
    [1, 0.382],
    [0.691, 0.618],
    [0.809, 1],
    [0.5, 0.764],
    [0.191, 1],
    [0.309, 0.618],
    [0, 0.382],
    [0.382, 0.382],
  ],
} as const satisfies Record<string, readonly (readonly [number, number])[]>;

export type HbPolygonKind = keyof typeof CORNERS;

export const HB_POLYGON_KINDS = Object.keys(CORNERS) as HbPolygonKind[];

export interface PolygonBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** گوشه‌های شکل در مختصاتِ صحنه؛ نقطه‌ی آخر همان نقطه‌ی اول است. */
export function polygonPath(polygon: HbPolygonKind, box: PolygonBox): [number, number][] {
  const corners = CORNERS[polygon].map(([across, down]): [number, number] => [
    box.x + across * box.width,
    box.y + down * box.height,
  ]);
  return [...corners, [...corners[0]!]];
}

export interface CreatePolygonOptions extends ElementSeedOptions, PolygonBox {
  polygon: HbPolygonKind;
  authorId: string;
  strokeColor: string;
  backgroundColor?: string;
  strokeWidth?: number;
  index?: string;
}

export function createPolygon(options: CreatePolygonOptions): HbLinearElement {
  const { polygon, authorId, strokeColor, backgroundColor, strokeWidth, index, ...rest } = options;
  const { x, y, width, height, ...seedOptions } = rest;
  const seed = resolveSeed(seedOptions);
  const path = polygonPath(polygon, { x, y, width, height });
  const [startX, startY] = path[0]!;

  return {
    ...buildBaseElement({
      id: `shp_${seed.makeId()}`,
      type: "line",
      // موتور خط را از نقطه‌ی اولش می‌شمارد، نه از گوشه‌ی کادرش.
      x: startX,
      y: startY,
      width,
      height,
      index: index ?? "a0",
      kind: "shape",
      authorId,
      seed,
    }),
    strokeColor,
    backgroundColor: backgroundColor ?? "transparent",
    strokeWidth: strokeWidth ?? 2,
    roundness: null,
    points: path.map(([px, py]) => [px - startX, py - startY]),
    startBinding: null,
    endBinding: null,
    startArrowhead: null,
    endArrowhead: null,
    elbowed: false,
  } as unknown as HbLinearElement;
}
