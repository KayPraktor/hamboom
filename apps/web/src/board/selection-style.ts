import {
  applyStickyPalette,
  applyStyle,
  bumpVersion,
  commonStyle,
  getKind,
  isPolygon,
  type StylePatch,
} from "@hamboom/canvas-core";
import type { HbElement, HbStickyColor, HbTextElement } from "@hamboom/shared-types";

import type { Edges } from "./place-box.ts";
import { settleText, textIn } from "./polygon-text.ts";

/**
 * نوارِ انتخاب چه چیزی نشان می‌دهد و هر دکمه‌اش چه چیزی را عوض می‌کند. خالص است؛ عنصرها همان اشیای صحنه‌اند.
 *
 * ⚠️ `withBoundElements`ِ canvas-core این‌جا به کار نمی‌آید: پیکان‌های وصل را هم برمی‌گردانَد، پس رنگِ نوشته‌ی یک شکل پیکانش را هم رنگ می‌کرد.
 */

export type Dash = NonNullable<StylePatch["strokeStyle"]>;

/** نبودنِ هر بخش یعنی همه‌ی انتخاب‌شده‌ها آن را ندارند؛ `null` یعنی دارند ولی یکی نیست. */
export interface SelectionLook {
  locked: boolean;
  canGroup: boolean;
  sticky?: HbStickyColor | null;
  fill?: string | null;
  line?: { color: string | null; width: number | null; dash?: Dash | null };
  text?: { size: number | null; color?: string | null };
}

export type StyleChange =
  | { kind: "sticky"; palette: HbStickyColor }
  | { kind: "fill"; color: string }
  | { kind: "line"; patch: Pick<StylePatch, "strokeColor" | "strokeWidth" | "strokeStyle"> }
  | { kind: "textColor"; color: string }
  | { kind: "textSize"; size: number };

/** اندازه‌ی نوشته که عوض شد، جا و اندازه‌ی متن و شاید بلندیِ ظرفش هم عوض می‌شود. */
export type LayoutText = (
  text: HbTextElement,
  container: HbElement | undefined,
) => {
  text: Partial<Pick<HbTextElement, "text" | "x" | "y" | "width" | "height">>;
  container?: { width: number; height: number };
};

const isText = (element: HbElement): element is HbTextElement => getKind(element) === "text";
const isFillable = (element: HbElement) =>
  // خطِ ساده برای موتور از خانواده‌ی شکل است، ولی زمینه‌ای ندارد که رنگ شود؛ خطِ بسته (مثلث، ستاره، …) دارد.
  getKind(element) === "shape" && (element.type !== "line" || isPolygon(element));
const hasLine = (element: HbElement) => ["shape", "connector", "draw"].includes(getKind(element));

/** انتخاب‌شده‌ها، بدونِ متنی که داخلِ یک انتخاب‌شده‌ی دیگر است؛ «انتخابِ همه» و گروه هر دو را می‌آورند. */
function selected(elements: readonly HbElement[], ids: ReadonlySet<string>): HbElement[] {
  const chosen = elements.filter(({ id, isDeleted }) => ids.has(id) && !isDeleted);
  const inPolygons = new Set(chosen.map((element) => textIn(elements, element)?.id));
  return chosen.filter(
    (element) =>
      !isText(element) ||
      !(inPolygons.has(element.id) || (element.containerId && ids.has(element.containerId))),
  );
}

/** تنها چیزِ انتخاب‌شده یک شکلِ تازه با نوشته‌ی داخلش است؟ برای موتور گروه است، برای کاربر نه. */
export function isPolygonWithText(
  elements: readonly HbElement[],
  ids: ReadonlySet<string>,
): boolean {
  const [only, ...rest] = selected(elements, ids);
  return only !== undefined && rest.length === 0 && textIn(elements, only) !== undefined;
}

/** متنِ هر انتخاب‌شده: خودش، یا آنچه داخلش نوشته شده. */
function textOf(elements: readonly HbElement[], owner: HbElement): HbTextElement | undefined {
  if (isText(owner)) return owner;
  return (
    elements.find(
      (element): element is HbTextElement =>
        isText(element) && element.containerId === owner.id && !element.isDeleted,
    ) ?? textIn(elements, owner)
  );
}

/** عنصری که خودِ موتور کشیده `customData` ندارد، هرچند نوعش آن را اجباری می‌داند. */
const stickyColor = ({ customData }: { customData?: Partial<HbElement["customData"]> }) =>
  customData?.hb?.sticky?.palette;

/** همان شرط‌های خودِ موتور، جز اینکه شکل و متنِ داخلش دو چیز شمرده نمی‌شوند. */
function canGroup(chosen: readonly HbElement[]): boolean {
  const [first, ...rest] = chosen;
  if (!first || rest.length === 0) return false;
  const together = first.groupIds.some((group) =>
    rest.every(({ groupIds }) => groupIds.includes(group)),
  );
  const ids = idsOf(chosen);
  return !together && !chosen.some(({ frameId }) => frameId !== null && ids.has(frameId));
}

const idsOf = (elements: readonly HbElement[]) => new Set(elements.map(({ id }) => id));

export function selectionLook(
  elements: readonly HbElement[],
  ids: ReadonlySet<string>,
): SelectionLook | null {
  const chosen = selected(elements, ids);
  if (chosen.length === 0) return null;

  const look: SelectionLook = {
    locked: chosen.some(({ locked }) => locked),
    canGroup: canGroup(chosen),
  };
  const common = commonStyle(chosen, idsOf(chosen));
  const hasSticky = chosen.some((element) => getKind(element) === "sticky");

  if (chosen.every((element) => getKind(element) === "sticky")) {
    const [first, ...rest] = chosen.map(stickyColor);
    look.sticky = rest.every((palette) => palette === first) ? (first ?? null) : null;
  }
  if (chosen.every(isFillable)) look.fill = common.backgroundColor ?? null;
  if (chosen.every(hasLine)) {
    look.line = {
      color: common.strokeColor ?? null,
      width: common.strokeWidth ?? null,
      // موتور استروکِ قلم را همیشه یکسره می‌کشد.
      ...(!chosen.some((element) => getKind(element) === "draw") && {
        dash: common.strokeStyle ?? null,
      }),
    };
  }
  const texts = chosen.map((element) => textOf(elements, element));
  if (texts.every((text) => text !== undefined && text.originalText.trim() !== "")) {
    const labels = texts as HbTextElement[];
    const style = commonStyle(labels, idsOf(labels));
    look.text = {
      size: style.fontSize ?? null,
      // رنگِ نوشته‌ی استیکی از رنگِ خودش می‌آید تا خوانا بماند.
      ...(!hasSticky && { color: style.strokeColor ?? null }),
    };
  }
  return look;
}

/** اگر چیزی عوض نشود همان آرایه برمی‌گردد، تا یک `Ctrl+Z`ِ بی‌اثر ساخته نشود. */
export function restyle(
  elements: HbElement[],
  ids: ReadonlySet<string>,
  change: StyleChange,
  layout: LayoutText,
): HbElement[] {
  const chosen = selected(elements, ids);
  const labels = chosen.flatMap((element) => textOf(elements, element) ?? []);

  switch (change.kind) {
    case "sticky": {
      const repainted = chosen.filter((element) => stickyColor(element) !== change.palette);
      if (repainted.length === 0) return elements;
      const touched = idsOf([
        ...repainted,
        ...repainted.flatMap((element) => textOf(elements, element) ?? []),
      ]);
      const painted = new Map(
        applyStickyPalette(
          elements.filter(({ id }) => touched.has(id)),
          change.palette,
        ).map((element) => [element.id, element]),
      );
      return elements.map((element) => painted.get(element.id) ?? element);
    }
    case "fill":
      return paint(elements, chosen, { backgroundColor: change.color });
    case "line":
      return paint(elements, chosen, change.patch);
    case "textColor":
      return paint(elements, labels, { strokeColor: change.color });
    case "textSize": {
      const resized = paint(elements, labels, { fontSize: change.size });
      if (resized === elements) return elements;
      return relayout(elements, resized, layout);
    }
  }
}

/** `applyStyle` نسخه را حتی با همان مقدارِ قبلی بالا می‌بَرد؛ آن که عوض نمی‌شود اصلاً به آن داده نمی‌شود. */
function paint(elements: HbElement[], targets: readonly HbElement[], patch: StylePatch) {
  const differs = targets.filter((element) =>
    Object.entries(patch).some(
      ([key, value]) => (element as unknown as Record<string, unknown>)[key] !== value,
    ),
  );
  return applyStyle(elements, idsOf(differs), patch);
}

function relayout(before: HbElement[], after: HbElement[], layout: LayoutText): HbElement[] {
  const patches = new Map<string, object>();
  after.forEach((element, at) => {
    if (element === before[at] || !isText(element)) return;
    const container = after.find(({ id }) => id === element.containerId);
    const next = layout(element, container);
    patches.set(element.id, next.text);
    const box = next.container;
    if (container && box && (box.width !== container.width || box.height !== container.height)) {
      patches.set(container.id, box);
    }
  });
  const laid = after.map((element) => {
    const patch = patches.get(element.id);
    return patch ? (bumpVersion({ ...element, ...patch }) as HbElement) : element;
  });
  return [...patches.keys()].reduce(settleText, laid);
}

/** کادرِ دورِ انتخاب‌شده‌ها در مختصاتِ صحنه. */
export function selectionBounds(
  elements: readonly HbElement[],
  ids: ReadonlySet<string>,
): Edges | null {
  const corners = selected(elements, ids).flatMap(outline);
  if (corners.length === 0) return null;
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

function outline(element: HbElement): [number, number][] {
  let [left, top, right, bottom] = [0, 0, element.width, element.height];
  if ("points" in element && element.points.length > 0) {
    // `x` و `y`ِ خط و قلم شروعِ آن است، نه گوشه‌ی کادرش؛ خط می‌تواند از آن‌جا به چپ و بالا رفته باشد.
    const xs = element.points.map(([x]) => x);
    const ys = element.points.map(([, y]) => y);
    [left, top, right, bottom] = [
      Math.min(...xs),
      Math.min(...ys),
      Math.max(...xs),
      Math.max(...ys),
    ];
  }
  const [middleX, middleY] = [(left + right) / 2, (top + bottom) / 2];
  const [sin, cos] = [Math.sin(element.angle), Math.cos(element.angle)];
  const at = (x: number, y: number): [number, number] => {
    const [dx, dy] = [x - middleX, y - middleY];
    return [element.x + middleX + dx * cos - dy * sin, element.y + middleY + dx * sin + dy * cos];
  };
  return [at(left, top), at(right, top), at(right, bottom), at(left, bottom)];
}
