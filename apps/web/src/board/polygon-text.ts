import { bumpVersion, getKind, isPolygon } from "@hamboom/canvas-core";
import type { HbElement, HbLinearElement, HbTextElement } from "@hamboom/shared-types";

/**
 * نوشته‌ی داخلِ مثلث، ستاره و بقیه‌ی شکل‌هایی که موتور ندارد. خالص است.
 *
 * موتور متنِ داخلِ شکل (`containerId`) را فقط برای مستطیل، بیضی و لوزیِ خودش دارد. این‌جا نوشته و شکل یک **گروهِ دوتایی**‌اند: با هم
 * جابه‌جا، تکثیر و حذف می‌شوند و همه‌ی این‌ها کارِ خودِ موتور است. هزینه‌اش: شکلِ نوشته‌دار فقط به تناسب بزرگ و کوچک می‌شود، چون موتور هر
 * گروهی را همین‌طور تغییرِ اندازه می‌دهد.
 */

type Point = readonly [number, number];
const isText = (element: HbElement): element is HbTextElement => getKind(element) === "text";
const isShape = (element: HbElement): element is HbLinearElement => isPolygon(element);

/** گوشه‌های شکل پیش از چرخش، و وسطِ کادرش که دورِ آن می‌چرخد. */
function corners(polygon: HbLinearElement): { path: Point[]; pivot: Point } {
  const path = polygon.points.map(([x, y]): Point => [polygon.x + x, polygon.y + y]);
  const mid = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
  return { path, pivot: [mid(path.map(([x]) => x)), mid(path.map(([, y]) => y))] };
}

function turn([x, y]: Point, [aroundX, aroundY]: Point, angle: number): Point {
  const [dx, dy] = [x - aroundX, y - aroundY];
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  return [aroundX + dx * cos - dy * sin, aroundY + dx * sin + dy * cos];
}

/** جاهایی که خطِ افقیِ این ارتفاع از لبه‌های شکل می‌گذرد، از چپ به راست. */
function crossings(path: readonly Point[], y: number): number[] {
  return path
    .slice(1)
    .flatMap(([x2, y2], at) => {
      const [x1, y1] = path[at]!;
      return y1 > y === y2 > y ? [] : [x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)];
    })
    .sort((a, b) => a - b);
}

/** مرکزِ سطح: در مثلث پایین‌تر از وسطِ کادر، یعنی همان جایی که جا برای نوشتن هست. */
function centroid(path: readonly Point[]): Point {
  let [area, sumX, sumY] = [0, 0, 0];
  path.slice(1).forEach(([x2, y2], at) => {
    const [x1, y1] = path[at]!;
    const cross = x1 * y2 - x2 * y1;
    area += cross;
    sumX += (x1 + x2) * cross;
    sumY += (y1 + y2) * cross;
  });
  return [sumX / (3 * area), sumY / (3 * area)];
}

/** سهمی از پهنای شکل در مرکزش که نوشته می‌گیرد؛ سطرِ بالا و پایین معمولاً جای تنگ‌تری دارند. */
const ROOM = 0.8;

function spotIn(polygon: HbLinearElement): { center: Point; width: number } {
  const { path, pivot } = corners(polygon);
  const center = centroid(path);
  const xs = crossings(path, center[1]);
  const right = xs.find((x) => x > center[0])!;
  const left = xs.filter((x) => x <= center[0]).at(-1)!;
  return { center: turn(center, pivot, polygon.angle), width: (right - left) * ROOM };
}

/** نوشته‌ی این شکل. متنی که کاربر خودش با شکل گروه کرده نوشته‌ی آن نیست: پهنایش ثابت نشده. */
export function textIn(
  elements: readonly HbElement[],
  polygon: HbElement,
): HbTextElement | undefined {
  const [pair] = polygon.groupIds;
  if (!pair || !isShape(polygon)) return undefined;
  const members = elements.filter(({ groupIds, isDeleted }) => groupIds[0] === pair && !isDeleted);
  if (members.length !== 2) return undefined;
  return members.find(
    (member): member is HbTextElement =>
      isText(member) && member.textAlign === "center" && !member.autoResize,
  );
}

/** شکلی که این متن نوشته‌ی آن است. */
export function polygonOf(
  elements: readonly HbElement[],
  text: HbElement,
): HbLinearElement | undefined {
  const [pair] = text.groupIds;
  if (!pair) return undefined;
  const polygon = elements.find(
    (element): element is HbLinearElement =>
      element.groupIds[0] === pair && !element.isDeleted && isShape(element),
  );
  return polygon && textIn(elements, polygon)?.id === text.id ? polygon : undefined;
}

/** بالاترین شکلِ تازه زیرِ این نقطه؛ اگر چیزِ دیگری رویش را پوشانده، هیچ. */
export function polygonAt(
  elements: readonly HbElement[],
  x: number,
  y: number,
): HbLinearElement | undefined {
  for (const element of [...elements].reverse()) {
    // قفل برای موتور هم زمینه است: نه کلیک می‌گیرد و نه چیزی داخلش نوشته می‌شود.
    if (element.isDeleted || element.locked) continue;
    if (isShape(element)) {
      const { path, pivot } = corners(element);
      const [localX, localY] = turn([x, y], pivot, -element.angle);
      const toTheLeft = crossings(path, localY).filter((edge) => edge < localX);
      if (toTheLeft.length % 2 === 1) return element;
      continue;
    }
    // خط، قلم و پیکان چیزی را نمی‌پوشانند و فریم زمینه است.
    if ("points" in element || getKind(element) === "frame") continue;
    const middle: Point = [element.x + element.width / 2, element.y + element.height / 2];
    const [localX, localY] = turn([x, y], middle, -element.angle);
    const covers =
      Math.abs(localX - middle[0]) <= element.width / 2 &&
      Math.abs(localY - middle[1]) <= element.height / 2;
    if (covers && !polygonOf(elements, element)) return undefined;
  }
  return undefined;
}

const replace = (elements: HbElement[], changes: ReadonlyMap<string, object>): HbElement[] =>
  elements.map((element) => {
    const change = changes.get(element.id);
    return change ? (bumpVersion({ ...element, ...change }) as HbElement) : element;
  });

const find = (elements: readonly HbElement[], id: string) =>
  elements.find((element) => element.id === id);

/** این متن را نوشته‌ی این شکل می‌کند: وسطش، با پهنایی که داخلش جا شود. */
export function writeInto(
  elements: HbElement[],
  textId: string,
  polygonId: string,
  pair: string,
): HbElement[] {
  const polygon = find(elements, polygonId) as HbLinearElement;
  const groupIds = [pair, ...polygon.groupIds];
  const { width } = spotIn(polygon);
  const joined = replace(
    elements,
    new Map<string, object>([
      [polygonId, { groupIds }],
      [
        textId,
        { groupIds, frameId: polygon.frameId, textAlign: "center", autoResize: false, width },
      ],
    ]),
  );
  return settleText(joined, textId);
}

/** نوشته‌ای را که بلندی‌اش عوض شده دوباره وسطِ شکلش می‌برد. اگر همان‌جاست همان آرایه برمی‌گردد. */
export function settleText(elements: HbElement[], textId: string): HbElement[] {
  const text = find(elements, textId);
  const polygon = text && polygonOf(elements, text);
  if (!polygon) return elements;
  const { center } = spotIn(polygon);
  const place = {
    x: center[0] - text.width / 2,
    y: center[1] - text.height / 2,
    angle: polygon.angle,
  };
  const isThere =
    Math.hypot(place.x - text.x, place.y - text.y) < 0.01 && place.angle === text.angle;
  return isThere ? elements : replace(elements, new Map([[textId, place]]));
}

/** شکلی را که نوشته‌اش خالی ماند یا پاک شد از گروهِ دوتایی بیرون می‌آورد. */
export function dropEmptyPairs(elements: HbElement[], pair: string): HbElement[] {
  const members = elements.filter(({ groupIds, isDeleted }) => groupIds[0] === pair && !isDeleted);
  const [only] = members;
  if (!only || members.length > 1 || !isShape(only)) return elements;
  return replace(elements, new Map([[only.id, { groupIds: only.groupIds.slice(1) }]]));
}
