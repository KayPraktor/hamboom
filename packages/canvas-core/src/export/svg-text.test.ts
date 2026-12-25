import { describe, expect, it } from "vitest";

import { repairSvgText } from "./svg-text";

const FONT = "data:font/woff2;base64,AAAA";

/** همان شکلی که موتور ۰٫۱۸٫۱ برای هر خطِ متن می‌سازد. */
function svgWith(...texts: { text: string; x: number; anchor: "start" | "middle" | "end" }[]) {
  const nodes = texts.map(
    (t) =>
      `<text x="${t.x}" y="10" font-family="Excalifont, Segoe UI Emoji" text-anchor="${t.anchor}" direction="rtl">${t.text}</text>`,
  );
  const parsed = new DOMParser().parseFromString(
    `<svg xmlns="http://www.w3.org/2000/svg"><defs></defs>${nodes.join("")}</svg>`,
    "image/svg+xml",
  );
  return parsed.documentElement as unknown as SVGSVGElement;
}

const attr = (svg: SVGSVGElement, name: string) =>
  [...svg.querySelectorAll("text")].map((node) => node.getAttribute(name));

describe("repairSvgText", () => {
  it("★ فارسیِ راست‌چین از لبه‌ی راستش لنگر می‌گیرد: در خطِ rtl آن لبه «start» است", () => {
    const svg = svgWith({ text: "سلام دنیا", x: 120, anchor: "end" });
    repairSvgText(svg, FONT);
    expect(attr(svg, "text-anchor")).toEqual(["start"]);
    expect(attr(svg, "direction")).toEqual(["rtl"]);
  });

  it("فارسیِ چپ‌چین برعکس: لبه‌ی چپِ خطِ rtl «end» است", () => {
    const svg = svgWith({ text: "سلام دنیا", x: 0, anchor: "end" });
    repairSvgText(svg, FONT);
    expect(attr(svg, "text-anchor")).toEqual(["end"]);
  });

  it("لاتین چپ‌چین start می‌ماند و لاتینِ راست‌چین end", () => {
    const svg = svgWith(
      { text: "plain Latin", x: 0, anchor: "start" },
      { text: "plain Latin", x: 90, anchor: "end" },
    );
    repairSvgText(svg, FONT);
    expect(attr(svg, "text-anchor")).toEqual(["start", "end"]);
    expect(attr(svg, "direction")).toEqual(["ltr", "ltr"]);
  });

  it("متنِ وسط‌چین وسط می‌مانَد", () => {
    const svg = svgWith({ text: "سلام", x: 50, anchor: "middle" });
    repairSvgText(svg, FONT);
    expect(attr(svg, "text-anchor")).toEqual(["middle"]);
  });

  it("★ جهت از اکثریتِ حروف می‌آید، مثلِ بوم؛ نه از اولین حرف مثلِ موتور", () => {
    const svg = svgWith({ text: "board تیمِ محصول برای برنامه‌ریزی", x: 200, anchor: "end" });
    repairSvgText(svg, FONT);
    expect(attr(svg, "direction")).toEqual(["rtl"]);
  });

  it("★ Vazirmatn یک‌بار داخلِ فایل می‌نشیند و پیش از فونتِ سیستم در فهرست است", () => {
    const svg = svgWith({ text: "یک", x: 10, anchor: "end" }, { text: "دو", x: 10, anchor: "end" });
    repairSvgText(svg, FONT);
    const css = [...svg.querySelectorAll("style")].map((node) => node.textContent).join("");
    expect(css.split(FONT)).toHaveLength(2);
    expect(attr(svg, "font-family")).toEqual([
      "Excalifont, Vazirmatn, Segoe UI Emoji",
      "Excalifont, Vazirmatn, Segoe UI Emoji",
    ]);
  });

  it("بوردِ بدونِ حرفِ فارسی فونتِ ۴۵ کیلوبایتی نمی‌گیرد", () => {
    const svg = svgWith({ text: "plain Latin", x: 0, anchor: "start" });
    repairSvgText(svg, FONT);
    expect(svg.outerHTML).not.toContain(FONT);
    expect(attr(svg, "font-family")).toEqual(["Excalifont, Segoe UI Emoji"]);
  });
});
