import {
  createConnector,
  createDraw,
  createFrame,
  createPolygon,
  createShape,
  createSticky,
  createText,
} from "@hamboom/canvas-core";
import type { HbElement, HbStickyColor } from "@hamboom/shared-types";
import { describe, expect, it, vi } from "vitest";

import { writeInto } from "./polygon-text.ts";
import {
  isPolygonWithText,
  type LayoutText,
  restyle,
  selectionBounds,
  selectionLook,
} from "./selection-style.ts";

// خودِ پکیج موتور را هم بار می‌کند که در jsdom بالا نمی‌آید؛ این‌ها همان سازنده‌ها و استایلِ واقعی‌اند.
vi.mock("@hamboom/canvas-core", async () => ({
  ...(await import("../../../../packages/canvas-core/src/theme/sticky-palette.ts")),
  ...(await import("../../../../packages/canvas-core/src/theme/tokens.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/factory.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/mapping.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/style.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/sticky.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/shape.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/polygon.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/text.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/connector.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/draw.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/frame.ts")),
}));

let made = 0;
/** ورودیِ مشترکِ سازنده‌ها؛ هر چیز کنارِ قبلی می‌نشیند. */
const base = () => ({ authorId: "u1", x: made++ * 300, y: 0 });
/** شناسه‌ها `<نام>` و متنِ داخلش `<نام>-text` می‌شود تا تست خواندنی بماند. */
const named = (name: string, [first, label]: HbElement[]): HbElement[] => [
  { ...first!, id: name, ...(label && { boundElements: [{ id: `${name}-text`, type: "text" }] }) },
  ...(label ? [{ ...label, id: `${name}-text`, containerId: name } as HbElement] : []),
];
const sticky = (name: string, palette: HbStickyColor = "yellow") =>
  named(name, createSticky({ ...base(), text: "سلام", palette }).elements);
const shape = (name: string, text?: string) =>
  named(
    name,
    createShape({ ...base(), shape: "rectangle", ...(text !== undefined && { text }) }).elements,
  );
const text = (name: string) => named(name, [createText({ ...base(), text: "عنوان" })])[0]!;
const arrow = (name: string) =>
  named(name, [
    createConnector({
      authorId: "u1",
      start: { box: { x: 0, y: 0 } },
      end: { box: { x: 200, y: 100 } },
    }),
  ])[0]!;
/** خطی که خودِ موتور کشیده: `customData`ِ ما را ندارد. */
const line = (name: string) =>
  ({ ...arrow(name), type: "line", customData: undefined }) as unknown as HbElement;
const triangle = (name: string) =>
  named(name, [
    createPolygon({
      ...base(),
      polygon: "triangle",
      width: 100,
      height: 80,
      strokeColor: "#1e1e1e",
    }),
  ])[0]!;
/** مثلثی که داخلش نوشته شده: دو عنصر در یک گروهِ دوتایی. */
const written = (name: string) =>
  writeInto(
    [triangle(name), { ...text(`${name}-text`), height: 25 }],
    `${name}-text`,
    name,
    "pair",
  );
const pen = (name: string) =>
  named(name, [
    createDraw({
      authorId: "u1",
      points: [
        [0, 0],
        [40, 30],
      ],
    }),
  ])[0]!;
const frame = (name: string) => named(name, [createFrame({ ...base(), name: "قاب" })])[0]!;
const patched = (elements: HbElement[], id: string, change: object) =>
  elements.map((element) =>
    element.id === id ? ({ ...element, ...change } as HbElement) : element,
  );

const look = (elements: HbElement[], ...selected: string[]) =>
  selectionLook(elements, new Set(selected));
const byId = (elements: HbElement[], id: string) =>
  elements.find((element) => element.id === id) as HbElement & Record<string, unknown>;
const noLayout: LayoutText = () => ({ text: {} });

describe("نوارِ انتخاب چه چیزی را نشان می‌دهد", () => {
  it("بدونِ انتخاب، یا وقتی انتخاب‌شده حذف شده، نواری نیست", () => {
    const all = sticky("s");
    expect(look(all)).toBeNull();
    expect(look(patched(all, "s", { isDeleted: true }), "s")).toBeNull();
  });

  it("استیکی: رنگِ خودش و اندازه‌ی نوشته، نه رنگِ خط و نه رنگِ نوشته", () => {
    const found = look(sticky("s", "pink"), "s");
    expect(found).toMatchObject({ locked: false, sticky: "pink" });
    expect(found?.text).toEqual({ size: expect.any(Number) });
    expect(found?.fill).toBeUndefined();
    expect(found?.line).toBeUndefined();
  });

  it("دو استیکیِ دو رنگ: هیچ رنگی علامت ندارد", () => {
    const all = [...sticky("a", "pink"), ...sticky("b", "yellow")];
    expect(look(all, "a", "b")?.sticky).toBeNull();
  });

  it("شکل: زمینه و خط؛ نوشته فقط وقتی چیزی نوشته شده", () => {
    const bare = look(shape("r"), "r");
    expect(bare?.fill).toEqual(expect.any(String));
    expect(bare?.line).toMatchObject({ color: expect.any(String), dash: "solid" });
    expect(bare?.text).toBeUndefined();
    expect(look(shape("r", "نام"), "r")?.text).toMatchObject({ color: expect.any(String) });
  });

  it("★ خطِ ساده زمینه ندارد، هرچند موتور آن را از خانواده‌ی شکل می‌داند", () => {
    const found = look([line("l")], "l");
    expect(found?.line).toBeDefined();
    expect(found?.fill).toBeUndefined();
  });

  it("★ مثلث هم برای موتور خط است، ولی مثلِ بقیه‌ی شکل‌ها زمینه دارد", () => {
    const all = [triangle("t"), ...shape("r")];
    expect(look(all, "t", "r")).toMatchObject({ fill: "transparent", line: { dash: "solid" } });
  });

  it("★ مثلثِ نوشته‌دار یک چیز است: زمینه، خط و نوشته، و چیزی برای گروه‌کردن ندارد", () => {
    const all = written("t");
    expect(look(all, "t", "t-text")).toMatchObject({
      canGroup: false,
      fill: "transparent",
      line: { dash: "solid" },
      text: { size: 20 },
    });
    // با یک شکلِ نوشته‌دارِ دیگر هنوز می‌شود همه را با هم عوض کرد.
    const both = [...all, ...shape("r", "نام")];
    expect(look(both, "t", "t-text", "r")).toMatchObject({ canGroup: true, text: { size: 20 } });
    // «باز کردنِ گروه» فقط برای گروهی است که خودِ کاربر ساخته.
    expect(isPolygonWithText(both, new Set(["t", "t-text"]))).toBe(true);
    expect(isPolygonWithText(both, new Set(["t", "t-text", "r"]))).toBe(false);
    expect(isPolygonWithText(both, new Set(["r"]))).toBe(false);
  });

  it("قلم خط‌چین نمی‌شود", () => {
    expect(look([arrow("c")], "c")?.line).toHaveProperty("dash", "solid");
    expect(look([pen("p")], "p")?.line).not.toHaveProperty("dash");
    expect(look([pen("p"), arrow("c")], "p", "c")?.line).not.toHaveProperty("dash");
  });

  it("متنِ آزاد فقط نوشته دارد", () => {
    const found = look([text("t")], "t");
    expect(found?.text).toMatchObject({ size: expect.any(Number), color: expect.any(String) });
    expect(found?.line).toBeUndefined();
  });

  it("★ چند چیزِ ناهمجنس: فقط آنچه همه دارند", () => {
    const all = [...sticky("s"), ...shape("r", "نام"), arrow("c"), frame("f")];
    const stickyAndShape = look(all, "s", "r");
    expect(stickyAndShape?.sticky).toBeUndefined();
    expect(stickyAndShape?.fill).toBeUndefined();
    expect(stickyAndShape?.text).toEqual({ size: expect.anything() });
    expect(look(all, "r", "c")?.line).toBeDefined();
    expect(look(all, "r", "c")?.fill).toBeUndefined();
    const withFrame = look(all, "r", "f");
    expect(withFrame).not.toBeNull();
    expect(withFrame?.line).toBeUndefined();
  });

  it("★ متنِ داخلِ شکل که با خودِ شکل انتخاب شده یک چیزِ جدا نیست", () => {
    // «انتخابِ همه» و گروه هر دو را در انتخاب می‌آورند.
    const all = shape("r", "نام");
    expect(look(all, "r", "r-text")).toEqual(look(all, "r"));
  });

  it("گروه: دستِ‌کم دو چیز که هنوز با هم گروه نیستند", () => {
    const all = [...shape("a", "نام"), ...shape("b")];
    // شکل و متنِ داخلش از پیش یک چیزند.
    expect(look(all, "a", "a-text")?.canGroup).toBe(false);
    expect(look(all, "a", "b")?.canGroup).toBe(true);
    const grouped = all.map((element) => ({ ...element, groupIds: ["inner", "g"] }));
    expect(look(grouped, "a", "b")?.canGroup).toBe(false);
    // دو گروهِ جدا را می‌شود یکی کرد.
    expect(look(patched(grouped, "b", { groupIds: ["h"] }), "a", "b")?.canGroup).toBe(true);
    // موتور قاب را با محتوای خودش گروه نمی‌کند.
    const framed = [...patched(shape("a"), "a", { frameId: "f" }), frame("f")];
    expect(look(framed, "a", "f")?.canGroup).toBe(false);
  });

  it("★ حتی یک چیزِ قفل کافی است تا دکمه «باز کردنِ قفل» باشد؛ خودِ موتور هم همین را می‌کند", () => {
    const all = patched([...shape("a"), ...shape("b")], "b", { locked: true });
    expect(look(all, "a")?.locked).toBe(false);
    expect(look(all, "a", "b")?.locked).toBe(true);
  });
});

describe("عوض کردنِ ظاهر", () => {
  it("رنگِ استیکی متنش را هم خوانا نگه می‌دارد، و به استیکیِ دیگر نمی‌رسد", () => {
    const all = [...sticky("a"), ...sticky("b")];
    const next = restyle(all, new Set(["a"]), { kind: "sticky", palette: "black" }, noLayout);
    expect(byId(next, "a").backgroundColor).toBe("#2C2C2C");
    expect(byId(next, "a-text").strokeColor).toBe("#FFFFFF");
    expect(byId(next, "b")).toBe(byId(all, "b"));
    expect(byId(next, "b-text")).toBe(byId(all, "b-text"));
    expect(look(next, "a")?.sticky).toBe("black");
  });

  it("زمینه و خطِ شکل به متنِ داخلش نمی‌رسد", () => {
    const all = shape("r", "نام");
    const filled = restyle(all, new Set(["r"]), { kind: "fill", color: "#FFF9B1" }, noLayout);
    expect(byId(filled, "r").backgroundColor).toBe("#FFF9B1");
    const lined = restyle(
      all,
      new Set(["r", "r-text"]),
      { kind: "line", patch: { strokeColor: "#ff0000", strokeStyle: "dashed" } },
      noLayout,
    );
    expect(byId(lined, "r")).toMatchObject({ strokeColor: "#ff0000", strokeStyle: "dashed" });
    expect(byId(lined, "r-text")).toBe(byId(all, "r-text"));
  });

  it("★ رنگِ نوشته به متن می‌رسد، نه به خودِ شکل و نه به پیکانی که به شکل وصل است", () => {
    const [box, label] = shape("r", "نام") as [HbElement, HbElement];
    const joined = {
      ...box,
      boundElements: [...(box.boundElements ?? []), { id: "c", type: "arrow" }],
    };
    const all = [joined as HbElement, label, arrow("c")];
    const next = restyle(all, new Set(["r"]), { kind: "textColor", color: "#ff0000" }, noLayout);
    expect(byId(next, "r-text").strokeColor).toBe("#ff0000");
    expect(byId(next, "r")).toBe(joined);
    expect(byId(next, "c")).toBe(all[2]);
  });

  it("★ اندازه‌ی نوشته دوباره چیده می‌شود: جای متن و اگر لازم شد بلندیِ ظرف", () => {
    const all = [...shape("r", "نام"), text("t")];
    const layout = vi.fn<LayoutText>((label, container) => ({
      text: { width: label.fontSize * 2, x: 7 },
      ...(container && { container: { width: container.width, height: 999 } }),
    }));
    const next = restyle(all, new Set(["r", "t"]), { kind: "textSize", size: 48 }, layout);
    expect(byId(next, "r-text")).toMatchObject({ fontSize: 48, width: 96, x: 7 });
    expect(byId(next, "r").height).toBe(999);
    expect(byId(next, "t")).toMatchObject({ fontSize: 48, width: 96 });
    // اندازه را با فونتِ تازه می‌سنجد، نه با قبلی.
    expect(layout.mock.calls.map(([label]) => label.fontSize)).toEqual([48, 48]);
    expect(layout.mock.calls.map(([, container]) => container?.id)).toEqual(["r", undefined]);
    // هر دو تغییر باید به سند برسند؛ پلِ همگام‌سازی فقط نسخه را می‌بیند.
    for (const id of ["r", "r-text", "t"]) {
      expect(byId(next, id).version).toBeGreaterThan(byId(all, id).version);
    }
  });

  it("★ نوشته‌ی مثلث هم با اندازه‌ی تازه وسطِ مثلث می‌مانَد، و رنگش جدا از خودِ مثلث است", () => {
    const all = written("t");
    const ids = new Set(["t", "t-text"]);
    const bigger = restyle(all, ids, { kind: "textSize", size: 36 }, () => ({
      text: { height: 90 },
    }));
    const [before, after] = [byId(all, "t-text"), byId(bigger, "t-text")];
    expect(after.height).toBe(90);
    expect(after.y + 45).toBeCloseTo(before.y + 12.5);
    expect(byId(bigger, "t")).toBe(byId(all, "t"));

    const red = restyle(all, ids, { kind: "textColor", color: "#e03131" }, noLayout);
    expect(byId(red, "t-text").strokeColor).toBe("#e03131");
    expect(byId(red, "t")).toBe(byId(all, "t"));
    const filled = restyle(all, ids, { kind: "fill", color: "#ffec99" }, noLayout);
    expect(byId(filled, "t").backgroundColor).toBe("#ffec99");
    expect(byId(filled, "t-text")).toBe(byId(all, "t-text"));
  });

  it("ظرفی که بلندی‌اش عوض نشد دست نمی‌خورد", () => {
    const all = shape("r", "نام");
    const next = restyle(all, new Set(["r"]), { kind: "textSize", size: 12 }, () => ({
      text: { width: 5 },
      container: { width: byId(all, "r").width, height: byId(all, "r").height },
    }));
    expect(byId(next, "r")).toBe(byId(all, "r"));
  });

  it("چیزی که عوض نمی‌شود همان آرایه است؛ وگرنه یک Ctrl+Z ِ بی‌اثر ساخته می‌شود", () => {
    const all = shape("r");
    const current = String(byId(all, "r").backgroundColor);
    expect(restyle(all, new Set(["r"]), { kind: "fill", color: current }, noLayout)).toBe(all);
    expect(restyle(all, new Set(["r"]), { kind: "textColor", color: "#ff0000" }, noLayout)).toBe(
      all,
    );
    const note = sticky("s", "pink");
    expect(restyle(note, new Set(["s"]), { kind: "sticky", palette: "pink" }, noLayout)).toBe(note);
  });
});

describe("کادرِ انتخاب", () => {
  const boxed = (id: string, change: object) =>
    patched(shape(id), id, { x: 100, y: 50, width: 40, height: 20, angle: 0, ...change });

  it("کادرِ دورِ همه، بدونِ حذف‌شده‌ها", () => {
    const all = [...boxed("a", {}), ...boxed("b", { x: 200, y: 0 }), ...boxed("c", { x: -900 })];
    expect(
      selectionBounds(patched(all, "c", { isDeleted: true }), new Set(["a", "b", "c"])),
    ).toEqual({
      left: 100,
      top: 0,
      right: 240,
      bottom: 70,
    });
    expect(selectionBounds(all, new Set())).toBeNull();
  });

  it("★ چرخیده: کادر دورِ شکلِ چرخیده است، نه شکلِ اولش", () => {
    const quarter = selectionBounds(boxed("a", { angle: Math.PI / 2 }), new Set(["a"]));
    expect(quarter?.left).toBeCloseTo(110);
    expect(quarter?.top).toBeCloseTo(40);
    expect(quarter?.right).toBeCloseTo(130);
    expect(quarter?.bottom).toBeCloseTo(80);
  });

  it("★ خطی که به چپ و بالا کشیده شده: `x` و `y` شروعِ خط است، نه گوشه‌ی کادر", () => {
    const back = {
      ...arrow("c"),
      x: 100,
      y: 100,
      width: 80,
      height: 60,
      points: [
        [0, 0],
        [-80, -60],
      ],
    } as HbElement;
    expect(selectionBounds([back], new Set(["c"]))).toEqual({
      left: 20,
      top: 40,
      right: 100,
      bottom: 100,
    });
  });
});
