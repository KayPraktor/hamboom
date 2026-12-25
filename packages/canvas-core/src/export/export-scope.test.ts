import { describe, expect, it } from "vitest";

import { createFrame } from "../elements/frame";
import { getKind, toExcalidraw } from "../elements/mapping";
import { createShape } from "../elements/shape";
import { createSticky } from "../elements/sticky";
import { detectBaseDirection } from "../text/bidi";
import { HB_FONT_FAMILY } from "../theme/tokens";
import { elementsInScope, frameNameLabels, type ExportElement } from "./export-scope";

const engine = (element: unknown) =>
  toExcalidraw(element as Parameters<typeof toExcalidraw>[0]) as unknown as ExportElement;

function board() {
  const frame = createFrame({ x: 0, y: 100, width: 400, height: 300, name: "قاب", authorId: "u" });
  const sticky = createSticky({ x: 20, y: 120, text: "سلام", authorId: "u" });
  const outside = createShape({ shape: "ellipse", x: 900, y: 0, authorId: "u" });
  const members = sticky.elements.map((element) => ({ ...element, frameId: frame.id }));
  const elements = [frame, ...members, ...outside.elements].map(engine);
  return { elements, frame, sticky: members, outside: outside.elements };
}

const ids = (elements: readonly ExportElement[]) => elements.map((element) => element.id);

describe("elementsInScope", () => {
  it("کلِ بورد یعنی همه‌ی عنصرها به همان ترتیب", () => {
    const { elements } = board();
    expect(elementsInScope(elements, { kind: "board" })).toEqual(elements);
  });

  it("★ انتخابِ استیکی متنِ داخلش را هم می‌آورد", () => {
    const { elements, sticky } = board();
    const picked = elementsInScope(elements, { kind: "selection", ids: [sticky[0]!.id] });
    expect(ids(picked)).toEqual(sticky.map((element) => element.id));
  });

  it("★ انتخابِ فریم عضوهایش و متنِ مقیدِ عضوهایش را هم می‌آورد", () => {
    const { elements, frame, sticky } = board();
    const picked = elementsInScope(elements, { kind: "selection", ids: [frame.id] });
    expect(ids(picked)).toEqual([frame.id, ...sticky.map((element) => element.id)]);
  });

  it("محدوده‌ی فریم بقیه‌ی بورد را هم نگه می‌دارد، چون بریدن کارِ موتور است", () => {
    const { elements, frame } = board();
    expect(elementsInScope(elements, { kind: "frame", id: frame.id })).toEqual(elements);
  });
});

describe("frameNameLabels", () => {
  it("★ نامِ فریم با همان فونتِ بقیه‌ی متنِ بورد ساخته می‌شود، بالای فریم و هم‌ترازِ لبه‌ی چپش", () => {
    const { elements, frame } = board();
    const [label, ...rest] = frameNameLabels(elements, (text) => text.length * 8);
    expect(rest).toHaveLength(0);
    const text = label as unknown as {
      text: string;
      fontFamily: number;
      x: number;
      y: number;
      width: number;
      height: number;
    };
    expect(getKind(label!)).toBe("text");
    expect(text.text).toBe("قاب");
    expect(detectBaseDirection(text.text)).toBe("rtl");
    expect(text.fontFamily).toBe(HB_FONT_FAMILY);
    expect(text.x).toBe(frame.x);
    expect(text.width).toBe(24);
    expect(text.y + text.height).toBeLessThan(frame.y);
  });

  it("نامِ بلندتر از فریم کوتاه می‌شود و از لبه‌اش بیرون نمی‌زند", () => {
    const frame = createFrame({
      x: 0,
      y: 0,
      width: 80,
      name: "نامِ خیلی خیلی بلند",
      authorId: "u",
    });
    const [label] = frameNameLabels([engine(frame)], (text) => text.length * 10);
    const { text, width } = label as unknown as { text: string; width: number };
    expect(text.endsWith("…")).toBe(true);
    expect(width).toBeLessThanOrEqual(80);
  });

  it("فریمِ بی‌نام همان برچسبی را می‌گیرد که روی بوم دیده می‌شود", () => {
    const frame = { ...engine(createFrame({ x: 0, y: 0, authorId: "u" })), name: null };
    const [label] = frameNameLabels([frame as unknown as ExportElement], () => 10);
    expect((label as unknown as { text: string }).text).toBe("Frame");
  });
});
