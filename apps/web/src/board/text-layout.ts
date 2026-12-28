import { convertToExcalidrawElements } from "@hamboom/canvas-core";

import type { LayoutText } from "./selection-style.ts";

type Skeleton = NonNullable<Parameters<typeof convertToExcalidrawElements>[0]>;
interface Measured {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** فاصله‌ی متن از هر لبه‌ی ظرفش در موتور (`BOUND_TEXT_PADDING`). */
const PADDING = 5;

/**
 * جا و اندازه‌ی نوشته، وقتی اندازه‌ی فونتش عوض شده.
 *
 * موتور بعد از نوشتنِ برنامه‌ای متن را دوباره نمی‌چیند: سطرها با پهنای قبلی می‌مانند و از شکل بیرون می‌زنند. تابعِ چیدنش هم عمومی نیست، ولی
 * سازنده‌ی «شکل با برچسب» همان را صدا می‌زند؛ یک نسخه‌ی دورریختنی می‌سازیم و فقط عددهایش را برمی‌داریم.
 */
export const layoutText: LayoutText = (text, container) => {
  const { originalText, fontSize, fontFamily, lineHeight, textAlign, verticalAlign } = text;
  const writing = { text: originalText, fontSize, fontFamily, lineHeight };
  const lay = (skeleton: object): Measured[] =>
    convertToExcalidrawElements([skeleton] as unknown as Skeleton, {
      regenerateIds: false,
    }) as unknown as Measured[];
  const label = { ...writing, textAlign, verticalAlign };

  if (container) {
    const [box, laid] = lay({ ...container, label }) as [Measured, Measured];
    const { x, y, width, height } = laid;
    return {
      text: { text: laid.text, x, y, width, height },
      ...(container.type !== "arrow" && { container: { width: box.width, height: box.height } }),
    };
  }
  if (!text.autoResize) {
    // پهنا را کاربر گذاشته؛ فقط سطرها دوباره می‌شکنند.
    const box = { type: "rectangle", x: 0, y: 0, width: text.width + 2 * PADDING, height: 1 };
    const laid = lay({ ...box, label })[1]!;
    return { text: { text: laid.text, height: laid.height } };
  }
  const { width, height } = lay({ type: "text", x: 0, y: 0, ...writing })[0]!;
  // همان قاعده‌ی خودِ موتور: لبه‌ای که متن به آن چسبیده ثابت می‌مانَد.
  const shift = { left: 0, center: 0.5, right: 1 }[textAlign] * (text.width - width);
  return {
    text: { x: text.x + shift, y: text.y + (text.height - height) / 2, width, height },
  };
};
