// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bindUndoShortcuts, type UndoScope } from "./undo.ts";

/** جای پنجره‌ی بورد، و داخلش بوم؛ موتور کلید را روی همان بوم می‌شنود. */
const pane = document.createElement("div");
const canvas = pane.appendChild(document.createElement("div"));
const engine = vi.fn();
canvas.addEventListener("keydown", engine);

const undo = vi.fn();
const redo = vi.fn();
let unbind = (): void => {};

beforeEach(() => {
  document.body.append(pane);
  unbind = bindUndoShortcuts(pane, { undo, redo } as unknown as UndoScope);
});
afterEach(() => {
  unbind();
  pane.remove();
});

function press(init: KeyboardEventInit, target: HTMLElement = canvas): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    ctrlKey: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

function field(tag: "textarea" | "input", type?: string): HTMLElement {
  const element = document.createElement(tag);
  if (type) element.setAttribute("type", type);
  return element;
}

describe("میان‌برهای واگرد", () => {
  // ★ ردیف‌های فارسی خودِ باگ‌اند: کلید به تاریخچه‌ی موتور می‌رسید و دو واگردِ جدا روی یک بورد کار می‌کردند (ADR-035).
  it.each<[string, KeyboardEventInit, "undo" | "redo"]>([
    ["Ctrl+Z", { key: "z", code: "KeyZ" }, "undo"],
    ["Ctrl+Shift+Z", { key: "Z", code: "KeyZ", shiftKey: true }, "redo"],
    ["Ctrl+Y", { key: "y", code: "KeyY" }, "redo"],
    ["Ctrl+Z با صفحه‌کلیدِ فارسی", { key: "ظ", code: "KeyZ" }, "undo"],
    ["Ctrl+Shift+Z با صفحه‌کلیدِ فارسی", { key: "ة", code: "KeyZ", shiftKey: true }, "redo"],
    ["Ctrl+Y با صفحه‌کلیدِ فارسی", { key: "غ", code: "KeyY" }, "redo"],
    // در این چیدمان جای Z و Y عوض است؛ خودِ حرفِ لاتین معتبر است، نه جای دکمه.
    ["Ctrl+Z با صفحه‌کلیدِ آلمانی", { key: "z", code: "KeyY" }, "undo"],
    ["Ctrl+Y با صفحه‌کلیدِ آلمانی", { key: "y", code: "KeyZ" }, "redo"],
  ])("%s یک بار و فقط به واگردِ ما می‌رسد", (_name, init, expected) => {
    press(init);
    expect(undo).toHaveBeenCalledTimes(expected === "undo" ? 1 : 0);
    expect(redo).toHaveBeenCalledTimes(expected === "redo" ? 1 : 0);
    expect(engine).not.toHaveBeenCalled();
  });

  it.each<[string, KeyboardEventInit]>([
    ["Z بدونِ Ctrl", { key: "z", code: "KeyZ", ctrlKey: false }],
    ["ظ بدونِ Ctrl", { key: "ظ", code: "KeyZ", ctrlKey: false }],
    ["Ctrl+C با صفحه‌کلیدِ فارسی", { key: "ز", code: "KeyC" }],
  ])("%s به موتور می‌رسد", (_name, init) => {
    press(init);
    expect(undo).not.toHaveBeenCalled();
    expect(redo).not.toHaveBeenCalled();
    expect(engine).toHaveBeenCalledOnce();
  });

  // ★ وسطِ نوشتن، واگرد مالِ خودِ متن است. واگردِ بورد در آن لحظه همان نوشته‌ی نیمه‌کاره را از صفحه برمی‌داشت.
  describe.each<[string, HTMLElement]>([
    ["نوشته‌ی روی بوم", field("textarea")],
    ["جعبه‌ی نامِ بورد", field("input")],
  ])("هنگامِ تایپ در %s", (_name, box) => {
    beforeEach(() => void canvas.append(box));
    afterEach(() => box.remove());

    it.each<[string, KeyboardEventInit]>([
      ["Ctrl+Z", { key: "z", code: "KeyZ" }],
      ["Ctrl+Z با صفحه‌کلیدِ فارسی", { key: "ظ", code: "KeyZ" }],
      ["Ctrl+Y با صفحه‌کلیدِ فارسی", { key: "غ", code: "KeyY" }],
    ])("%s دست‌نخورده به مرورگر می‌رسد", (_key, init) => {
      const event = press(init, box);
      expect(undo).not.toHaveBeenCalled();
      expect(redo).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });
  });

  it.each(["radio", "checkbox"])("فوکوس روی %s جلوی واگردِ بورد را نمی‌گیرد", (type) => {
    const box = canvas.appendChild(field("input", type));
    press({ key: "z", code: "KeyZ" }, box);
    box.remove();
    expect(undo).toHaveBeenCalledOnce();
  });
});
