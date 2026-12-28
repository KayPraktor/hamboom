import { describe, expect, it } from "vitest";

import { type BoardMenuState, boardMenuItems } from "./board-menu-items.ts";

const base: BoardMenuState = {
  on: "element",
  readOnly: false,
  locked: false,
  canGroup: false,
  canUngroup: false,
};
const labels = (state: Partial<BoardMenuState>) =>
  boardMenuItems({ ...base, ...state }).map(({ label }) => label);

describe("گزینه‌های راست‌کلیک", () => {
  it("روی یک چیز", () => {
    expect(labels({})).toEqual([
      "کپی",
      "چسباندن",
      "تکثیر",
      "بردن به جلو",
      "بردن به عقب",
      "قفل",
      "حذف",
    ]);
  });

  it("گروه‌بندی فقط وقتی کاری می‌کند", () => {
    expect(labels({ canGroup: true })).toContain("گروه‌بندی");
    expect(labels({ canUngroup: true })).toContain("باز کردن گروه");
    expect(labels({ canUngroup: true })).not.toContain("گروه‌بندی");
  });

  it("★ چیزِ قفل: نه حذف و نه جابه‌جایی، فقط باز کردنش", () => {
    expect(labels({ locked: true, canUngroup: true })).toEqual(["کپی", "باز کردن قفل"]);
  });

  it("جای خالی", () => {
    expect(labels({ on: "canvas" })).toEqual(["چسباندن", "انتخاب همه", "برازش با صفحه"]);
  });

  it("★ بیننده و کامنت‌گذار: فقط کپی، و روی جای خالی هیچ", () => {
    expect(labels({ readOnly: true })).toEqual(["کپی"]);
    expect(labels({ readOnly: true, locked: true })).toEqual(["کپی"]);
    expect(labels({ readOnly: true, on: "canvas" })).toEqual([]);
  });

  it("★ کلیدی که روی صفحه‌کلیدِ فارسی کار نمی‌کند نوشته نمی‌شود", () => {
    // موتور Ctrl+D و مانندش را از حرفِ لاتین می‌شناسد؛ کپی و چسباندن را خودِ مرورگر می‌دهد.
    const keyed = boardMenuItems({ ...base, canGroup: true }).filter(({ keys }) => keys);
    expect(keyed.map(({ id }) => id)).toEqual(["copy", "paste", "delete"]);
  });
});
