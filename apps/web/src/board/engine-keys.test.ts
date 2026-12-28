import { afterEach, describe, expect, it, vi } from "vitest";

import { type EngineAction, runEngineAction } from "./engine-keys.ts";

function board() {
  const pane = document.createElement("div");
  pane.innerHTML = `<div class="excalidraw" tabindex="0"></div>`;
  document.body.append(pane);
  const keys: Record<string, unknown>[] = [];
  // موتور کلید را با React و از ریشه‌ی صفحه می‌گیرد، پس رویداد باید بالا برود.
  pane.addEventListener("keydown", ({ key, code, ctrlKey, shiftKey, metaKey, altKey }) => {
    keys.push({ key, code, ctrlKey, shiftKey, metaKey, altKey });
  });
  return { pane, keys };
}
const onMac = (platform: string) =>
  vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("کارهای خودِ موتور از منوی ما", () => {
  const plain = { ctrlKey: false, shiftKey: false, metaKey: false, altKey: false };
  it.each<[EngineAction, object]>([
    ["duplicate", { ...plain, key: "d", ctrlKey: true }],
    ["selectAll", { ...plain, key: "a", ctrlKey: true }],
    ["group", { ...plain, key: "g", ctrlKey: true }],
    ["ungroup", { ...plain, key: "G", ctrlKey: true, shiftKey: true }],
    ["toggleLock", { ...plain, key: "l", ctrlKey: true, shiftKey: true }],
    ["bringToFront", { ...plain, code: "BracketRight", ctrlKey: true, shiftKey: true }],
    ["sendToBack", { ...plain, code: "BracketLeft", ctrlKey: true, shiftKey: true }],
    ["delete", { ...plain, key: "Delete" }],
    ["write", { ...plain, key: "Enter" }],
  ])("%s", (action, expected) => {
    onMac("Win32");
    const { pane, keys } = board();
    runEngineAction(pane, action);
    expect(keys).toEqual([expect.objectContaining(expected)]);
  });

  it("★ مک: موتور آن‌جا Cmd می‌خواهد و برای جلو و عقب Cmd+Option", () => {
    onMac("MacIntel");
    const { pane, keys } = board();
    runEngineAction(pane, "duplicate");
    runEngineAction(pane, "bringToFront");
    expect(keys).toEqual([
      expect.objectContaining({ key: "d", metaKey: true, ctrlKey: false }),
      expect.objectContaining({
        code: "BracketRight",
        metaKey: true,
        altKey: true,
        shiftKey: false,
      }),
    ]);
  });

  it("بومی که هنوز بالا نیامده خطا نمی‌دهد", () => {
    expect(() => runEngineAction(document.createElement("div"), "delete")).not.toThrow();
  });
});
