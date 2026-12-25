import { describe, expect, it } from "vitest";

import { exportFileName, exportWarning } from "./board-export.ts";

describe("exportFileName", () => {
  it("عنوانِ فارسیِ بورد را با نیم‌فاصله‌اش نگه می‌دارد", () => {
    expect(exportFileName("برنامه\u200cی سه\u200cماهه", "png")).toBe(
      "برنامه\u200cی سه\u200cماهه.png",
    );
  });

  it("نویسه‌ای را که ویندوز در نامِ فایل نمی‌پذیرد برمی‌دارد", () => {
    expect(exportFileName('گزارش ۱۴۰۵/۱۰: "نهایی"?', "pdf")).toBe("گزارش ۱۴۰۵ ۱۰ نهایی.pdf");
  });

  it("نویسه‌ی جهتِ نامرئی پسوندِ فایل را جابه‌جا نشان نمی‌دهد", () => {
    expect(exportFileName("طرح\u202Egnp.exe\u200F", "svg")).toBe("طرحgnp.exe.svg");
  });

  it("نقطه و فاصله‌ی دو سرِ عنوان به نام نمی‌رسد", () => {
    expect(exportFileName(" ..طرح.. ", "png")).toBe("طرح.png");
  });

  it("عنوانِ بلند کوتاه می‌شود، بی‌شکستنِ شکلک", () => {
    const name = exportFileName("🎯".repeat(200), "png");
    expect(name).toBe(`${"🎯".repeat(100)}.png`);
  });

  it("وقتی از عنوان چیزی نمانَد نامِ پیش‌فرض می‌گیرد", () => {
    expect(exportFileName("///", "png")).toBe("بورد.png");
    expect(exportFileName("", "svg")).toBe("بورد.svg");
  });
});

describe("exportWarning", () => {
  it("وقتی خروجی همان است که خواسته شده بود چیزی نمی‌گوید", () => {
    expect(exportWarning({ format: "png", scale: 2 }, { scale: 2, missingImages: 0 })).toBeNull();
  });

  it("کاهشِ وضوح را با عددِ واقعی و راهِ چاره می‌گوید", () => {
    const text = exportWarning({ format: "pdf", scale: 3 }, { scale: 0.9917, missingImages: 0 });
    expect(text).toContain("۰٫۹۹");
    expect(text).toContain("SVG");
  });

  it("SVG مقیاس ندارد و هشدارِ وضوح نمی‌گیرد", () => {
    expect(exportWarning({ format: "svg", scale: 3 }, { scale: 1, missingImages: 0 })).toBeNull();
  });

  it("تصویرِ نرسیده را می‌شمارد", () => {
    const text = exportWarning({ format: "png", scale: 1 }, { scale: 1, missingImages: 2 });
    expect(text).toContain("۲ تصویر");
  });
});
