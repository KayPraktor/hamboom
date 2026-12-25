import type { CommentAnchor } from "@hamboom/shared-types";

/**
 * سنجاقِ کامنت به چه می‌چسبد و حالا کجاست.
 *
 * ★ همه‌چیز در مختصاتِ **صحنه** است و هرگز آینه نمی‌شود، حتی در راست‌به‌چپ (استثنای P6).
 */

/** آنچه از یک عنصرِ بوم لازم است؛ هم عنصرِ موتور و هم `HbElement` همین شکل را دارند. */
export interface AnchorElement {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** رادیان، حولِ مرکزِ جعبه. */
  angle: number;
  isDeleted: boolean;
  containerId?: string | null;
}

interface Point {
  x: number;
  y: number;
}

/** جعبه‌ی این‌ها بیشترش جای خالی است؛ سنجاقی که به آن بچسبد به چیزی که کاربر ندیده چسبیده. */
const HOLLOW = new Set(["arrow", "line", "freedraw"]);
const FRAMES = new Set(["frame", "magicframe"]);

function rotate(point: Point, center: Point, angle: number): Point {
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: center.x + dx * cos - dy * sin, y: center.y + dx * sin + dy * cos };
}

const centerOf = (element: AnchorElement): Point => ({
  x: element.x + element.width / 2,
  y: element.y + element.height / 2,
});

/** جای نسبیِ نقطه داخلِ جعبه‌ی عنصر، یا `null` اگر بیرونش است. */
function relativeTo(element: AnchorElement, point: Point): { relX: number; relY: number } | null {
  const local = rotate(point, centerOf(element), -element.angle);
  const relX = (local.x - element.x) / element.width;
  const relY = (local.y - element.y) / element.height;
  return relX >= 0 && relX <= 1 && relY >= 0 && relY <= 1 ? { relX, relY } : null;
}

const canHold = (element: AnchorElement): boolean =>
  !element.isDeleted &&
  !HOLLOW.has(element.type) &&
  // متنِ داخلِ شکل با تایپ جابه‌جا و کوچک و بزرگ می‌شود؛ صاحبش همان شکل است.
  (element.containerId ?? null) === null &&
  element.width > 0 &&
  element.height > 0;

export const elementsById = (
  elements: readonly AnchorElement[],
): ReadonlyMap<string, AnchorElement> => new Map(elements.map((element) => [element.id, element]));

/** `elements` به ترتیبِ لایه‌ها، از زیر به رو. */
export function anchorAt(elements: readonly AnchorElement[], x: number, y: number): CommentAnchor {
  // فریم در ترتیبِ لایه‌ها رویِ محتوای خودش می‌نشیند، پس فقط وقتی چیزِ دیگری زیرِ کلیک نیست.
  const topFirst = [...elements].reverse();
  for (const framesOnly of [false, true]) {
    for (const element of topFirst) {
      if (!canHold(element) || FRAMES.has(element.type) !== framesOnly) continue;
      const relative = relativeTo(element, { x, y });
      if (relative !== null) return { kind: "element", elementId: element.id, ...relative, x, y };
    }
  }
  return { kind: "point", x, y };
}

/**
 * سنجاقِ عنصرِ حذف‌شده گم نمی‌شود و جایش هم نمی‌پَرد: حذف در سند نرم است، پس آخرین جای عنصر هنوز هست.
 * اگر هیچ ردی از عنصر نباشد، همان جایی که کامنت گذاشته شد.
 */
export function anchorPoint(
  anchor: CommentAnchor,
  elements: ReadonlyMap<string, AnchorElement>,
): Point {
  if (anchor.kind === "element") {
    const element = elements.get(anchor.elementId);
    if (element !== undefined) {
      const local = {
        x: element.x + anchor.relX * element.width,
        y: element.y + anchor.relY * element.height,
      };
      return rotate(local, centerOf(element), element.angle);
    }
  }
  return { x: anchor.x, y: anchor.y };
}
