import { describe, expect, it } from "vitest";

import { isInSight, placeMenu, placeNear } from "./place-box.ts";

const pane = { width: 1000, height: 600 };
const insets = { top: 72, right: 84, bottom: 72, left: 16 };
const size = { width: 200, height: 48 };
const near = (left: number, top: number, right: number, bottom: number, box = size) =>
  placeNear({ left, top, right, bottom }, box, pane, insets, 12);

describe("جای نوارِ انتخاب", () => {
  it("بالای چیزِ انتخاب‌شده و هم‌مرکز با آن", () => {
    expect(near(400, 300, 500, 360)).toEqual({ left: 350, top: 240 });
  });

  it("بالا جا نبود ⇒ پایینش", () => {
    expect(near(400, 100, 500, 160)).toEqual({ left: 350, top: 172 });
  });

  it("★ چیزی که کلِ صفحه را پر کرده: نوار بالای صفحه می‌مانَد، نه بیرونِ آن", () => {
    expect(near(-200, -200, 1200, 900)).toEqual({ left: 400, top: 72 });
  });

  it("★ کنارِ لبه: زیرِ نوار ابزار و بیرونِ صفحه نمی‌رود", () => {
    expect(near(900, 300, 980, 360).left).toBe(1000 - 84 - 200);
    expect(near(0, 300, 40, 360).left).toBe(16);
  });

  it("صفحه‌ی باریک‌تر از نوار: از لبه‌ی شروع (راست) دیده می‌شود", () => {
    // رابط راست‌به‌چپ است؛ اولین دکمه‌ها سمتِ راست‌اند و آن‌ها نباید بیرون بیفتند.
    expect(near(400, 300, 500, 360, { width: 950, height: 48 }).left).toBe(1000 - 84 - 950);
  });

  it("چیزی که از دید بیرون رفته نوار ندارد", () => {
    const seen = (left: number, top: number, right: number, bottom: number) =>
      isInSight({ left, top, right, bottom }, pane);
    expect(seen(-300, 300, -50, 360)).toBe(false);
    expect(seen(400, 700, 500, 800)).toBe(false);
    // همین که یک گوشه‌اش دیده شود کافی است.
    expect(seen(-300, 300, 30, 360)).toBe(true);
    // خطِ راستِ افقی بلندی ندارد ولی دیده می‌شود.
    expect(seen(100, 300, 200, 300)).toBe(true);
  });
});

describe("جای منوی راست‌کلیک", () => {
  const menu = { width: 220, height: 300 };
  const open = (x: number, y: number) => placeMenu({ x, y }, menu, pane, 8);

  it("راست‌به‌چپ: از نقطه‌ی کلیک به چپ و پایین باز می‌شود", () => {
    expect(open(600, 100)).toEqual({ left: 380, top: 100 });
  });

  it("چپ جا نبود ⇒ به راست", () => {
    expect(open(100, 100)).toEqual({ left: 100, top: 100 });
  });

  it("پایین جا نبود ⇒ تا لبه بالا می‌آید", () => {
    expect(open(600, 550)).toEqual({ left: 380, top: 600 - 8 - 300 });
  });

  it("★ گوشیِ افقی، منوی بلندتر از صفحه: از بالا شروع می‌شود تا اولین گزینه دیده شود", () => {
    expect(placeMenu({ x: 600, y: 200 }, { width: 220, height: 700 }, pane, 8).top).toBe(8);
  });
});
