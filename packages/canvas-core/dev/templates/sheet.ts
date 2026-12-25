import {
  convertToExcalidrawElements,
  createConnector,
  createFontString,
  createShape,
  createSticky,
  createText,
  getStickySwatch,
  HB_TYPO,
  HB_UI_COLORS,
  measureLineWidth,
  wrapTextGreedy,
  type HbShapeKind,
} from "@hamboom/canvas-core";
import type { HbElement, HbStickyColor } from "@hamboom/shared-types";

/**
 * ورقِ کشیدنِ یک قالب — روی سازنده‌های خودِ `canvas-core`.
 *
 * ★ متنِ داخلِ شکل را **خودِ موتور** می‌چیند (`convertToExcalidrawElements`)، نه یک فرمولِ دوم: وگرنه با اولین ویرایشِ کاربر متن
 * می‌پرید. اگر متن جا نشود موتور ظرف را بلندتر می‌کند؛ این‌جا همان لحظه خطا می‌شود، نه وقتی کاربر بازش کرد.
 *
 * خروجی قطعی است (شناسه، seed و زمانِ ثابت) تا بازسازی بدونِ تغییر، diff نسازد.
 */

export interface Placed {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

type TextElement = HbElement & {
  originalText: string;
  fontSize: number;
  fontFamily: number;
  lineHeight: number;
};

export const WHITE = HB_UI_COLORS.surface;
export const MUTED = HB_UI_COLORS.textMuted;
export const LINE = HB_UI_COLORS.borderStrong;

/** زمینه‌ی خیلی کم‌رنگ برای سطح‌های بزرگ؛ رنگِ استیکی روی سطحِ بزرگ سنگین است. */
const SOFT: Partial<Record<HbStickyColor, string>> = {
  yellow: "#FFFCE0",
  green: "#ECFAEC",
  mint: "#E7FBF7",
  blue: "#EAF2FD",
  violet: "#F1EEFD",
  pink: "#FDEEF7",
  red: "#FDECEC",
  orange: "#FFF2E3",
  gray: "#F7F8FA",
};
export const soft = (color: HbStickyColor): string => SOFT[color] ?? WHITE;
/** رنگِ پررنگِ همان خانواده، برای تیتر و حاشیه (کنتراستش در `theme/` سنجیده شده). */
export const accent = (color: HbStickyColor): string => getStickySwatch(color).accent;
export const tint = (color: HbStickyColor): string => getStickySwatch(color).bg;

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
/** ایندکسِ کسریِ معتبر برای لایه‌ی `i`: `a0…az` و بعد `b00…`. */
const layer = (i: number): string =>
  i < 62 ? `a${DIGITS[i]!}` : `b${DIGITS[Math.floor((i - 62) / 62)]!}${DIGITS[(i - 62) % 62]!}`;

const round = (n: number): number => Math.round(n * 100) / 100;
const lineWidth = (text: string, size: number): number =>
  measureLineWidth(text, createFontString(size, "Excalifont"));

export function createSheet(slug: string) {
  const elements: HbElement[] = [];
  let id = 0;
  let state = 1;
  const seed = {
    authorId: "template",
    now: 1_766_534_400_000,
    makeId: () => `${slug}_${++id}`,
    random: () => (state = (state * 48_271) % 2_147_483_647) / 2_147_483_647,
  };

  const push = (element: HbElement): void => {
    elements.push({ ...element, index: layer(elements.length) } as HbElement);
  };
  const placed = ({ id: elementId, x, y, width, height }: HbElement): Placed => ({
    id: elementId,
    x,
    y,
    width,
    height,
  });

  /** جای متنِ داخلِ ظرف را از موتور می‌گیرد. */
  const settle = (container: HbElement, element: HbElement): HbElement => {
    const label = element as TextElement;
    const [box, text] = convertToExcalidrawElements([
      {
        type: container.type as "rectangle",
        x: container.x,
        y: container.y,
        width: container.width,
        height: container.height,
        label: {
          text: label.originalText,
          fontSize: label.fontSize,
          fontFamily: label.fontFamily,
          lineHeight: label.lineHeight,
        } as { text: string },
      },
    ]) as unknown as [HbElement, HbElement & { text: string }];
    if (box.height !== container.height || box.width !== container.width) {
      throw new Error(
        `${slug}: «${label.originalText}» در ${container.width}×${container.height} جا نشد`,
      );
    }
    return {
      ...label,
      text: text.text,
      x: round(text.x),
      y: round(text.y),
      width: round(text.width),
      height: round(text.height),
    } as HbElement;
  };

  const sheet = {
    elements,

    box(options: {
      x: number;
      y: number;
      width: number;
      height: number;
      shape?: HbShapeKind;
      text?: string;
      size?: number;
      color?: string;
      fill?: string;
      stroke?: string;
    }): Placed {
      const { size = 20, color = HB_UI_COLORS.text, fill = WHITE, stroke = LINE } = options;
      const made = createShape({
        shape: options.shape ?? "rectangle",
        x: options.x,
        y: options.y,
        width: options.width,
        height: options.height,
        backgroundColor: fill,
        strokeColor: stroke,
        ...(options.text === undefined ? {} : { text: options.text }),
        ...seed,
      });
      push(made.shape);
      if (made.text !== null) {
        push(settle(made.shape, { ...made.text, fontSize: size, strokeColor: color } as HbElement));
      }
      return placed(made.shape);
    },

    sticky(x: number, y: number, text: string, palette: HbStickyColor, side = 180): Placed {
      const made = createSticky({ x, y, text, palette, ...seed });
      const container = { ...made.container, width: side, height: side } as HbElement;
      push(container);
      push(settle(container, made.text));
      return placed(container);
    },

    /** متنِ آزادِ راست‌چین؛ `right` لبه‌ی راستِ آن است. با `width` شکسته می‌شود. */
    text(options: {
      right: number;
      y: number;
      text: string;
      size?: number;
      color?: string;
      width?: number;
    }): void {
      const { right, y, text, size = 16, color = HB_UI_COLORS.text, width } = options;
      const base = createText({ x: 0, y, text, fontSize: size, color, ...seed });
      const lines = width === undefined ? [text] : wrapTextGreedy(text, width, size, lineWidth);
      const actual = width ?? round(lineWidth(text, size));
      push({
        ...base,
        x: right - actual,
        width: actual,
        height: round(lines.length * size * HB_TYPO.lineHeight),
        text: lines.join("\n"),
        autoResize: width === undefined,
      } as HbElement);
    },

    /** خطِ وصل بین دو ظرف، چسبیده به هر دو. */
    connect(from: Placed, to: Placed, { arrow = true, color = MUTED as string } = {}): void {
      const connector = {
        ...createConnector({
          start: { elementId: from.id, box: from },
          end: { elementId: to.id, box: to },
          style: "straight",
          strokeColor: color,
          ...seed,
        }),
        strokeWidth: 2,
        ...(arrow ? {} : { endArrowhead: null }),
      } as HbElement;
      push(connector);
      // موتور فقط وقتی خط را دنبالِ شکل می‌کشد که شکل هم آن را بشناسد.
      for (const end of [from, to]) {
        const at = elements.findIndex((e) => e.id === end.id);
        const shape = elements[at]!;
        elements[at] = {
          ...shape,
          boundElements: [...(shape.boundElements ?? []), { id: connector.id, type: "arrow" }],
        } as HbElement;
      }
    },

    heading(right: number, title: string, hint: string): void {
      sheet.text({ right, y: 0, text: title, size: 36 });
      sheet.text({ right, y: 64, text: hint, size: 20, color: MUTED });
    },
  };
  return sheet;
}

export type Sheet = ReturnType<typeof createSheet>;
