import { createShape } from "@hamboom/canvas-core";
import type { HbElement } from "@hamboom/shared-types";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { createSceneSignal } from "./scene-signal.ts";
import { SelectionLayer, type SelectionLayerProps } from "./SelectionLayer.tsx";

// خودِ پکیج موتور را هم بار می‌کند که در jsdom بالا نمی‌آید؛ بقیه‌اش همان کدِ واقعی است.
vi.mock("@hamboom/canvas-core", async () => ({
  ...(await import("../../../../packages/canvas-core/src/theme/sticky-palette.ts")),
  ...(await import("../../../../packages/canvas-core/src/theme/tokens.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/factory.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/mapping.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/style.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/sticky.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/shape.ts")),
  ...(await import("../../../../packages/canvas-core/src/engine/scene-commit.ts")),
}));

const box = createShape({ authorId: "u1", x: 10, y: 10, shape: "rectangle" }).shape;
const ELEMENT_MENU = [{ name: "cut" }, { name: "copy" }, "separator"];
const CANVAS_MENU = [{ name: "paste" }, { name: "selectAll" }];

/** موتورِ بدلی: فقط آن سه چیزی که لایه از آن می‌خواهد. */
function fakeEngine() {
  let elements: HbElement[] = [box];
  let state: Record<string, unknown> = { selectedElementIds: {}, selectedGroupIds: {} };
  const listeners = new Set<(elements: unknown, state: unknown) => void>();
  return {
    updateScene: vi.fn((next: { elements?: HbElement[] }) => {
      elements = next.elements ?? elements;
    }),
    getAppState: () => state,
    getSceneElementsIncludingDeleted: () => elements,
    onChange: (listener: (elements: unknown, state: unknown) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (next: object) =>
      act(() => {
        state = { ...state, ...next };
        for (const listener of listeners) listener(elements, state);
      }),
  };
}

function show(props: Partial<SelectionLayerProps> = {}) {
  const engine = fakeEngine();
  const pane = document.createElement("div");
  pane.innerHTML = `<div class="excalidraw" tabindex="0"><canvas></canvas></div>`;
  document.body.append(pane);
  pane.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 600 }) as DOMRect;
  const did = { onEdited: vi.fn(), onFit: vi.fn(), onNotice: vi.fn() };
  const element = (more: Partial<SelectionLayerProps> = {}) => (
    <SelectionLayer
      api={engine as never}
      pane={pane}
      scene={createSceneSignal()}
      project={(x, y) => ({ x, y })}
      insets={{ top: 0, right: 0, bottom: 0, left: 0 }}
      selecting
      readOnly={false}
      {...did}
      {...props}
      {...more}
    />
  );
  const view = render(element(), {
    container: document.body.appendChild(document.createElement("div")),
  });
  const root = pane.firstElementChild as HTMLElement;
  const keys: string[] = [];
  root.addEventListener("keydown", ({ key, code }) => keys.push(key || code));
  return { engine, pane, root, keys, did, update: (more: object) => view.rerender(element(more)) };
}
const select = { selectedElementIds: { [box.id]: true } };
const bar = () => screen.queryByRole("toolbar");
const menu = () => screen.queryByRole("menu");
const options = () =>
  screen.queryAllByRole("menuitem").map((item) => item.getAttribute("aria-label"));

describe("لایه‌ی انتخاب روی بوم", () => {
  it("نوار با انتخاب می‌آید و با رها‌کردنش می‌رود", () => {
    const { engine } = show();
    expect(bar()).toBeNull();
    engine.set(select);
    expect(bar()).toBeInTheDocument();
    engine.set({ selectedElementIds: { [box.id]: false } });
    expect(bar()).toBeNull();
  });

  it.each([
    "selectedElementsAreBeingDragged",
    "isResizing",
    "isRotating",
    "newElement",
    "selectionElement",
    "editingTextElement",
    "multiElement",
    "editingLinearElement",
    "croppingElementId",
  ])("وسطِ کار (%s) سرِ راه نیست", (flag) => {
    const { engine } = show();
    engine.set({ ...select, [flag]: { id: "x" } });
    expect(bar()).toBeNull();
    engine.set({ [flag]: null });
    expect(bar()).toBeInTheDocument();
  });

  it("★ تا دکمه‌ی ماوس روی بوم پایین است نمی‌آید؛ راست‌کلیک پنهانش نمی‌کند", () => {
    const { engine, root } = show();
    // jsdom به `fireEvent.pointerDown` شماره‌ی دکمه نمی‌دهد.
    const press = (button: number) =>
      fireEvent(
        root.querySelector("canvas")!,
        new MouseEvent("pointerdown", { button, bubbles: true }),
      );
    engine.set(select);
    press(0);
    expect(bar()).toBeNull();
    fireEvent.pointerUp(document.body);
    expect(bar()).toBeInTheDocument();
    press(2);
    expect(bar()).toBeInTheDocument();
  });

  it("با ابزارِ دیگر و برای بیننده نواری نیست", () => {
    const { engine, update } = show();
    engine.set(select);
    update({ selecting: false });
    expect(bar()).toBeNull();
    update({ readOnly: true });
    expect(bar()).toBeNull();
  });

  it("★ تغییر یک ورودیِ واگرد می‌سازد و به همتاها می‌رسد؛ تغییرِ بی‌اثر هیچ‌کدام", async () => {
    const { engine, did } = show();
    engine.set(select);
    await userEvent.click(screen.getByRole("button", { name: "رنگِ زمینه" }));
    await userEvent.click(screen.getByRole("button", { name: "سبز" }));
    expect(engine.updateScene).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ captureUpdate: "IMMEDIATELY" }),
    );
    expect(engine.getSceneElementsIncludingDeleted()[0]).toMatchObject({
      backgroundColor: "#C9F2C7",
    });
    expect(did.onEdited).toHaveBeenCalledOnce();

    await userEvent.click(screen.getByRole("button", { name: "سبز" }));
    expect(did.onEdited).toHaveBeenCalledOnce();
  });

  it("راست‌کلیک منوی خودمان را باز می‌کند، و هر راست‌کلیکِ تازه دوباره", async () => {
    const { engine } = show();
    engine.set({ ...select, contextMenu: { left: 5, top: 5, items: ELEMENT_MENU } });
    expect(options()).toContain("تکثیر");
    await userEvent.keyboard("{Escape}");
    expect(menu()).toBeNull();
    // موتور شیءِ منویش را تا کلیکِ بعدی نگه می‌دارد؛ همان شیء نباید منو را زنده کند.
    engine.set({ zoom: 2 });
    expect(menu()).toBeNull();
    engine.set({ contextMenu: { left: 5, top: 5, items: CANVAS_MENU } });
    expect(options()).toEqual(["چسباندن", "انتخاب همه", "برازش با صفحه"]);
  });

  it("★ گزینه کارش را با فوکوسِ روی بوم می‌کند", async () => {
    const { engine, root, keys, did } = show();
    engine.set({ ...select, contextMenu: { left: 5, top: 5, items: ELEMENT_MENU } });
    await userEvent.click(screen.getByRole("menuitem", { name: "حذف" }));
    expect(keys).toEqual(["Delete"]);
    expect(root).toHaveFocus();
    engine.set({ contextMenu: { left: 5, top: 5, items: CANVAS_MENU } });
    await userEvent.click(screen.getByRole("menuitem", { name: "برازش با صفحه" }));
    expect(did.onFit).toHaveBeenCalledOnce();
  });

  it("★ بازکردنِ قفل با صفحه‌کلید: دکمه‌اش ناپدید می‌شود، پس فوکوس باید به بوم برگردد", async () => {
    const { engine, root, keys } = show();
    act(() => engine.updateScene({ elements: [{ ...box, locked: true }] }));
    engine.set(select);
    screen.getByRole("button", { name: "باز کردن قفل" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(keys).toHaveLength(1);
    expect(root).toHaveFocus();
  });

  it("بیننده: روی چیزها فقط کپی، روی جای خالی منویی نیست", () => {
    const { engine } = show({ readOnly: true });
    engine.set({ ...select, contextMenu: { left: 5, top: 5, items: ELEMENT_MENU } });
    expect(options()).toEqual(["کپی"]);
    engine.set({ contextMenu: { left: 5, top: 5, items: CANVAS_MENU } });
    expect(menu()).toBeNull();
  });

  it("★ مرورگر چسباندن را نگذاشت: به‌جای سکوت، راهش گفته می‌شود", async () => {
    // jsdom حافظه‌ی چسباندن ندارد، درست مثلِ مرورگری که اجازه نداده.
    const { engine, did } = show();
    engine.set({ contextMenu: { left: 5, top: 5, items: CANVAS_MENU } });
    fireEvent.click(screen.getByRole("menuitem", { name: "چسباندن" }));
    await vi.waitFor(() =>
      expect(did.onNotice).toHaveBeenCalledWith(expect.stringContaining("Ctrl+V")),
    );
  });

  it("گروه باز می‌شود، حتی وقتی گروه‌بندیِ دوباره معنی ندارد", () => {
    const { engine } = show();
    engine.set({
      ...select,
      selectedGroupIds: { g: true },
      contextMenu: { left: 5, top: 5, items: ELEMENT_MENU },
    });
    expect(options()).toContain("باز کردن گروه");
  });
});
