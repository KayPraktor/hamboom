import type { ToolId } from "@hamboom/canvas-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bindBoardKeys } from "./board-keys.ts";

// خودِ پکیج موتور را هم بار می‌کند که در jsdom بالا نمی‌آید؛ این همان جدولِ واقعیِ نوار است.
vi.mock(
  "@hamboom/canvas-core",
  () => import("../../../../packages/canvas-core/src/ui/toolbar-tools.ts"),
);

/** جای بوم: موتور کلید را روی همین عنصر می‌شنود و اگر مالِ خودش باشد نمی‌گذارد به `window` برسد. */
const canvas = document.createElement("div");
const engine = vi.fn((event: Event) => event.stopPropagation());
canvas.addEventListener("keydown", engine);

const picked = vi.fn<(tool: ToolId | undefined) => void>();
let accept = true;
let unbind = (): void => {};

beforeEach(() => {
  document.body.append(canvas);
  accept = true;
  unbind = bindBoardKeys((_event, tool) => {
    picked(tool);
    return accept && tool !== undefined;
  });
});
afterEach(() => {
  unbind();
  document.body.replaceChildren();
  vi.clearAllMocks();
});

function press(init: KeyboardEventInit, on: Element = canvas): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  on.dispatchEvent(event);
  return event;
}

describe("کلیدهای بورد", () => {
  // ★ خودِ باگ: با فوکوس روی بوم، موتور کلید را زودتر می‌گرفت. P قلمِ خودش را روشن می‌کرد، L خط می‌کشید و V استیکی را خاموش نمی‌کرد.
  it.each<[string, ToolId]>([
    ["v", "select"],
    ["h", "hand"],
    ["n", "sticky"],
    ["t", "text"],
    ["r", "shape"],
    ["c", "connector"],
    ["p", "pen"],
    ["u", "image"],
    ["f", "frame"],
    ["k", "comment"],
    ["e", "eraser"],
    ["l", "laser"],
  ])("%s روی بوم همان %sِ نوار است و به موتور نمی‌رسد", (key, tool) => {
    const event = press({ key, code: `Key${key.toUpperCase()}` });
    expect(picked).toHaveBeenCalledExactlyOnceWith(tool);
    expect(engine).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
  });

  // موتور برای این سه هم ابزارِ خودش را دارد؛ قلم و تصویرِ هم‌بوم چیزِ دیگری‌اند.
  it.each<[string, string, ToolId]>([
    ["x", "KeyX", "pen"],
    ["7", "Digit7", "pen"],
    ["9", "Digit9", "image"],
  ])("%s هم به ابزارِ خودمان می‌رسد", (key, code, tool) => {
    press({ key, code });
    expect(picked).toHaveBeenCalledExactlyOnceWith(tool);
    expect(engine).not.toHaveBeenCalled();
  });

  it.each<[string, string, ToolId]>([
    ["ر", "KeyV", "select"],
    ["د", "KeyN", "sticky"],
    ["ح", "KeyP", "pen"],
    ["م", "KeyL", "laser"],
  ])("با صفحه‌کلیدِ فارسی هم، %s", (key, code, tool) => {
    press({ key, code });
    expect(picked).toHaveBeenCalledExactlyOnceWith(tool);
  });

  it("در صفحه‌کلیدهای لاتینِ دیگر خودِ حرف مهم است، نه جای دکمه", () => {
    press({ key: "a", code: "KeyQ" });
    expect(picked).toHaveBeenCalledExactlyOnceWith(undefined);
    press({ key: "p", code: "KeyR" });
    expect(picked).toHaveBeenLastCalledWith("pen");
  });

  it("با CapsLock هم کار می‌کند", () => {
    press({ key: "P", code: "KeyP" });
    expect(picked).toHaveBeenCalledExactlyOnceWith("pen");
  });

  it("Shift همراهِ حرف مالِ موتور است (Shift+H عنصر را برمی‌گردانَد، دست را روشن نمی‌کند)", () => {
    press({ key: "H", code: "KeyH", shiftKey: true });
    expect(picked).not.toHaveBeenCalledWith("hand");
    expect(engine).toHaveBeenCalledOnce();
  });

  it.each(["ctrlKey", "metaKey", "altKey"])("کلیدِ همراه با %s دست نمی‌خورد", (modifier) => {
    const event = press({ key: "v", code: "KeyV", [modifier]: true });
    expect(picked).not.toHaveBeenCalled();
    expect(engine).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(false);
  });

  it("کلیدی که قبول نشود به موتور می‌رسد (وسطِ کشیدن)", () => {
    accept = false;
    const event = press({ key: "v", code: "KeyV" });
    expect(engine).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(false);
  });

  it("هنگامِ نوشتن و زیرِ پنجره‌ی باز کاری نمی‌کند", () => {
    const field = document.createElement("textarea");
    canvas.append(field);
    press({ key: "p", code: "KeyP" }, field);
    field.remove();

    const dialog = document.createElement("dialog");
    document.body.append(dialog);
    dialog.showModal();
    press({ key: "p", code: "KeyP" });
    expect(picked).not.toHaveBeenCalled();
  });
});
