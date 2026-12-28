import { afterEach, describe, expect, it, vi } from "vitest";

import { gridLines, gridStep, rememberGrid, savedGrid } from "./board-grid.ts";

const ZOOMS = [0.1, 0.13, 0.25, 0.5, 0.65, 1, 1.5, 2, 2.5, 3, 7, 12.5, 30];

describe("فاصله‌ی خط‌های شبکه", () => {
  it("در بزرگ‌نماییِ عادی هر ۲۰ واحد یک خط", () => {
    expect(gridStep(1)).toEqual({ gap: 20, faint: 1 });
  });

  it.each(ZOOMS)("★ در بزرگ‌نماییِ %s روی صفحه نه به هم می‌چسبند و نه گم می‌شوند", (zoom) => {
    const onScreen = gridStep(zoom).gap * zoom;
    expect(onScreen).toBeGreaterThanOrEqual(10);
    expect(onScreen).toBeLessThan(50);
  });

  it("خط‌های ریز آرام پیدا می‌شوند، نه یک‌دفعه", () => {
    expect(gridStep(0.5).faint).toBe(0);
    expect(gridStep(0.75).faint).toBeCloseTo(0.5);
    expect(gridStep(2).faint).toBe(1);
  });
});

describe("جای خط‌ها", () => {
  it("★ خط همان‌جایی است که موتور آن نقطه‌ی بورد را می‌کشد", () => {
    const lines = gridLines({ scroll: 37.3, zoom: 0.8, length: 400, ratio: 2 });
    const expected = [-20, 0, 20, 40].map((point) => Math.round((point + 37.3) * 0.8 * 2));
    expect(lines.slice(0, 4).map(({ at }) => at)).toEqual(expected);
  });

  it("★ از لبه تا لبه پر است و بیرونش چیزی نیست، هرچقدر هم بورد جابه‌جا شده باشد", () => {
    for (const scroll of [0, -12_345.6, 9_876.5]) {
      const at = gridLines({ scroll, zoom: 1.3, length: 900, ratio: 1 }).map((line) => line.at);
      expect(at[0]).toBeGreaterThanOrEqual(0);
      expect(at[0]).toBeLessThan(27);
      expect(at.at(-1)).toBeLessThan(900);
      expect(at.at(-1)).toBeGreaterThan(900 - 27);
    }
  });

  it("هر پنجمین خط پررنگ‌تر است، از مبدأِ بورد شمرده و نه از لبه‌ی صفحه", () => {
    const strongAt = (scroll: number) =>
      gridLines({ scroll, zoom: 1, length: 320, ratio: 1 })
        .filter(({ strong }) => strong)
        .map(({ at }) => at);
    expect(strongAt(0)).toEqual([0, 100, 200, 300]);
    expect(strongAt(30)).toEqual([30, 130, 230]);
    expect(strongAt(-130)).toEqual([70, 170, 270]);
  });
});

describe("انتخابِ کاربر روی همین دستگاه می‌مانَد", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("تا کسی خاموشش نکرده روشن است، و خاموش خاموش می‌مانَد", () => {
    expect(savedGrid()).toBe(true);
    rememberGrid(false);
    expect(savedGrid()).toBe(false);
    rememberGrid(true);
    expect(savedGrid()).toBe(true);
  });

  it("مرورگری که حافظه نمی‌دهد بورد را از کار نمی‌اندازد", () => {
    const refuse = () => {
      throw new DOMException("denied", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
    expect(() => rememberGrid(false)).not.toThrow();
    expect(savedGrid()).toBe(true);
  });
});
