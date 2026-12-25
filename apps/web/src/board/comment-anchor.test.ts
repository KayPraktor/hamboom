import { describe, expect, it } from "vitest";

import { anchorAt, anchorPoint, type AnchorElement, elementsById } from "./comment-anchor.ts";

/** مربعِ ۱۰۰×۱۰۰ در (۰،۰)، مگر چیزی عوض شود. */
const box = (over: Partial<AnchorElement> = {}): AnchorElement => ({
  id: "a",
  type: "rectangle",
  x: 0,
  y: 0,
  width: 100,
  height: 100,
  angle: 0,
  isDeleted: false,
  ...over,
});

describe("anchorAt — کلیک به چه چیزی می‌چسبد", () => {
  it("جای خالی ⇒ نقطه", () => {
    expect(anchorAt([box()], 300, 40)).toEqual({ kind: "point", x: 300, y: 40 });
  });

  it("★ رویی‌ترین عنصر، با جای نسبی داخلِ همان عنصر", () => {
    const under = box({ id: "under" });
    const over = box({ id: "over", x: 50, y: 50 });
    expect(anchorAt([under, over], 75, 60)).toEqual({
      kind: "element",
      elementId: "over",
      relX: 0.25,
      relY: 0.1,
      x: 75,
      y: 60,
    });
    // ترتیبِ آرایه همان ترتیبِ لایه‌هاست.
    expect(anchorAt([over, under], 75, 60)).toMatchObject({ elementId: "under" });
  });

  it("عنصرِ حذف‌شده، خط و پیکان و قلم، و جعبه‌ی بی‌مساحت نادیده‌اند", () => {
    for (const ignored of [
      box({ isDeleted: true }),
      box({ type: "arrow" }),
      box({ type: "line" }),
      box({ type: "freedraw" }),
      box({ width: 0 }),
    ]) {
      expect(anchorAt([ignored], 0, 50).kind).toBe("point");
    }
  });

  it("★ متنِ داخلِ استیکی ⇒ خودِ استیکی، چون متن با تایپ اندازه‌اش عوض می‌شود", () => {
    const sticky = box({ id: "sticky" });
    const label = box({ id: "label", type: "text", containerId: "sticky" });
    expect(anchorAt([sticky, label], 50, 50)).toMatchObject({ elementId: "sticky" });
  });

  it("★ فریم فقط وقتی که زیرِ کلیک عنصرِ دیگری نیست (فریم در ترتیبِ لایه‌ها رویِ محتوایش است)", () => {
    const child = box({ id: "child", x: 10, y: 10, width: 20, height: 20 });
    const frame = box({ id: "frame", type: "frame" });
    expect(anchorAt([child, frame], 15, 15)).toMatchObject({ elementId: "child" });
    expect(anchorAt([child, frame], 80, 80)).toMatchObject({ elementId: "frame" });
  });

  it("★ عنصرِ چرخیده: نقطه‌ی بیرونِ شکلِ چرخیده به آن نمی‌چسبد", () => {
    // نوارِ ۲۰۰×۲۰ با ۹۰ درجه چرخش عملاً عمودی است: x از ۹۰ تا ۱۱۰، y از -۹۰ تا ۱۱۰.
    const bar = box({ width: 200, height: 20, angle: Math.PI / 2 });
    expect(anchorAt([bar], 10, 10).kind).toBe("point");
    expect(anchorAt([bar], 100, 100)).toMatchObject({ kind: "element", elementId: "a" });
  });
});

describe("anchorPoint — سنجاق حالا کجاست", () => {
  it("نقطه همان‌جا می‌مانَد", () => {
    expect(anchorPoint({ kind: "point", x: 7, y: 9 }, elementsById([]))).toEqual({ x: 7, y: 9 });
  });

  it("★ عنصر که جابه‌جا و بزرگ شود، سنجاق دنبالش می‌رود", () => {
    const anchor = anchorAt([box()], 25, 50);
    expect(anchorPoint(anchor, elementsById([box({ x: 400, y: 300, width: 200 })]))).toEqual({
      x: 450,
      y: 350,
    });
  });

  it("★ و با چرخشِ عنصر هم می‌چرخد، در همان نقطه‌ی عنصر", () => {
    const bar = box({ width: 200, height: 20, angle: Math.PI / 2 });
    const anchor = anchorAt([bar], 100, 100);
    const back = anchorPoint(anchor, elementsById([bar]));
    expect(back.x).toBeCloseTo(100);
    expect(back.y).toBeCloseTo(100);

    const flat = anchorPoint(anchor, elementsById([box({ width: 200, height: 20 })]));
    expect(flat.x).toBeCloseTo(190);
    expect(flat.y).toBeCloseTo(10);
  });

  it("★ عنصر حذف شد ⇒ سنجاق همان جایی می‌مانَد که عنصر آخرین بار بود، نه جایی که کامنت گذاشته شده بود", () => {
    const anchor = anchorAt([box()], 25, 50);
    expect(anchorPoint(anchor, elementsById([box({ isDeleted: true, x: 900 })]))).toEqual({
      x: 925,
      y: 50,
    });
  });

  it("عنصری که هیچ ردی از آن نیست ⇒ جایی که کامنت گذاشته شد، نه هیچ", () => {
    expect(anchorPoint(anchorAt([box()], 25, 50), elementsById([]))).toEqual({ x: 25, y: 50 });
  });
});
