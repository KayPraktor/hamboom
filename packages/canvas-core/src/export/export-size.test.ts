import { describe, expect, it } from "vitest";

import { fitExportSize, HB_EXPORT_MAX_PIXELS, HB_EXPORT_MAX_SIDE } from "./export-size";

describe("fitExportSize", () => {
  it("بوردِ معمولی همان مقیاسی را می‌گیرد که خواسته شده", () => {
    expect(fitExportSize(1000, 500, 3)).toEqual({ width: 3000, height: 1500, scale: 3 });
  });

  it("پیکسلِ کسری به بالا گرد می‌شود تا لبه‌ی بورد بریده نشود", () => {
    expect(fitExportSize(100.2, 50.1, 1)).toEqual({ width: 101, height: 51, scale: 1 });
  });

  it("★ بالاتر از سقفِ مساحت مقیاس کم می‌شود و نسبتِ تصویر می‌مانَد", () => {
    const size = fitExportSize(20_000, 10_000, 2);
    expect(size.scale).toBeLessThan(2);
    // گردکردن به بالا حداکثر یک ردیف و یک ستون اضافه می‌کند.
    expect(size.width * size.height).toBeLessThanOrEqual(
      HB_EXPORT_MAX_PIXELS + size.width + size.height,
    );
    expect(size.width * size.height).toBeGreaterThan(HB_EXPORT_MAX_PIXELS * 0.99);
    expect(size.width / size.height).toBeCloseTo(2, 2);
  });

  it("بوردِ دراز و باریک هم از بیشینه‌ی طولِ یک ضلع نمی‌گذرد", () => {
    const size = fitExportSize(100_000, 100, 1);
    expect(size.width).toBeLessThanOrEqual(HB_EXPORT_MAX_SIDE);
    expect(size.scale).toBeLessThan(1);
  });

  it("سقفِ کوچک‌تر، برای تلاشِ دوباره، همان قاعده را دارد", () => {
    const size = fitExportSize(4000, 4000, 1, 4_000_000);
    expect(size.scale).toBeCloseTo(0.5, 5);
  });

  it("هیچ ضلعی صفر نمی‌شود", () => {
    const size = fitExportSize(1_000_000, 1, 1);
    expect(size.height).toBeGreaterThanOrEqual(1);
  });
});
