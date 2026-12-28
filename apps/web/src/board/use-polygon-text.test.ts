import { createPolygon, createText } from "@hamboom/canvas-core";
import type { HbElement } from "@hamboom/shared-types";
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { textIn } from "./polygon-text.ts";
import { usePolygonText } from "./use-polygon-text.ts";

// خودِ پکیج موتور را هم بار می‌کند که در jsdom بالا نمی‌آید؛ بقیه‌اش همان کدِ واقعی است.
vi.mock("@hamboom/canvas-core", async () => ({
  ...(await import("../../../../packages/canvas-core/src/elements/factory.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/mapping.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/polygon.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/text.ts")),
  // نمای بی‌جابه‌جایی و بی‌بزرگ‌نمایی: صفحه و صحنه یکی‌اند.
  viewportCoordsToSceneCoords: ({ clientX, clientY }: MouseEvent) => ({ x: clientX, y: clientY }),
}));

const star = {
  ...createPolygon({
    polygon: "star",
    authorId: "u1",
    x: 100,
    y: 100,
    width: 200,
    height: 200,
    strokeColor: "#1e1e1e",
  }),
  id: "star",
};
/** نوشته‌ای که موتور با دوبار کلیک این‌جا باز کرده و هنوز خالی است. */
const opened = (x: number, y: number) =>
  ({ ...createText({ authorId: "u1", x, y }), id: "t", height: 25 }) as HbElement;

/** موتورِ بدلی: صحنه، وضعیت، و خبرِ تغییر. */
function setup(options: { selecting?: boolean; canEdit?: boolean } = {}) {
  let elements: HbElement[] = [star];
  let state: Record<string, unknown> = {
    activeTool: { type: "selection" },
    scrollX: 0,
    scrollY: 0,
    offsetLeft: 0,
    offsetTop: 0,
    zoom: { value: 1 },
    selectedElementIds: {},
    editingTextElement: null,
  };
  let listener: (elements: unknown, state: unknown) => void = () => undefined;
  const api = {
    getAppState: () => state,
    getSceneElementsIncludingDeleted: () => elements,
    updateScene: vi.fn((next: { elements?: HbElement[]; appState?: object }) => {
      elements = next.elements ?? elements;
      state = { ...state, ...next.appState };
    }),
    onChange: (next: typeof listener) => {
      listener = next;
      return () => (listener = () => undefined);
    },
  };
  const pane = document.createElement("div");
  pane.innerHTML = `<div class="excalidraw"><canvas></canvas></div>`;
  document.body.append(pane);
  const keys: string[] = [];
  pane.firstElementChild!.addEventListener("keydown", (event) =>
    keys.push((event as KeyboardEvent).key),
  );
  const onEdited = vi.fn();
  const { unmount } = renderHook(() =>
    usePolygonText({
      api: api as never,
      pane,
      selecting: options.selecting ?? true,
      canEdit: options.canEdit ?? true,
      onEdited,
    }),
  );
  return {
    api,
    pane,
    keys,
    onEdited,
    unmount,
    get: (id: string) => elements.find((element) => element.id === id)!,
    all: () => elements,
    state: () => state,
    /** کاری که خودِ موتور می‌کند: صحنه و وضعیت را عوض و خبر می‌کند. */
    engine: (next: { elements?: HbElement[]; state?: object }) => {
      elements = next.elements ?? elements;
      state = { ...state, ...next.state };
      listener(elements, state);
    },
    doubleClick: (x: number, y: number) => {
      const event = new MouseEvent("dblclick", {
        clientX: x,
        clientY: y,
        bubbles: true,
        cancelable: true,
      });
      const reached = vi.fn();
      document.body.addEventListener("dblclick", reached, { once: true });
      pane.querySelector("canvas")!.dispatchEvent(event);
      document.body.removeEventListener("dblclick", reached);
      return reached.mock.calls.length > 0;
    },
  };
}
const editing = (text: HbElement | null) => ({ editingTextElement: text });
const patch = (elements: HbElement[], id: string, change: object) =>
  elements.map((element) =>
    element.id === id ? ({ ...element, ...change } as HbElement) : element,
  );
/** ستاره‌ای که داخلش «سلام» نوشته شده و نوشتنش تمام شده. */
function labelled() {
  const board = setup();
  const text = opened(180, 190);
  board.engine({ elements: [star, text], state: editing(text) });
  board.engine({ elements: patch(board.all(), "t", { text: "سلام", originalText: "سلام" }) });
  board.engine({ state: { ...editing(null), selectedElementIds: { t: true } } });
  return board;
}

describe("نوشتن داخلِ شکل‌های تازه", () => {
  it("★ نوشته‌ای که داخلِ ستاره باز شد همان لحظه مالِ ستاره می‌شود", () => {
    const board = setup();
    const text = opened(180, 190);
    board.engine({ elements: [star, text], state: editing(text) });
    expect(textIn(board.all(), board.get("star"))?.id).toBe("t");
    expect(board.get("t").x + board.get("t").width / 2).toBeCloseTo(200);
    expect(board.onEdited).toHaveBeenCalled();
  });

  it("★ جعبه‌ی نوشتن هم سطر می‌شکند؛ موتور آن را برای متنِ آزاد باز کرده که یک سطرِ بلند است", () => {
    const board = setup();
    const text = opened(180, 190);
    const box = document.createElement("textarea");
    box.className = "excalidraw-wysiwyg";
    box.style.whiteSpace = "pre";
    board.pane.firstElementChild!.append(box);
    board.engine({ elements: [star, text], state: editing(text) });
    expect(box.style.whiteSpace).toBe("pre-wrap");
    expect(box.style.wordBreak).toBe("break-word");
  });

  it("بیرونِ شکل، یا متنی که از قبل بوده، متنِ آزاد می‌مانَد", () => {
    const outside = setup();
    const text = opened(105, 105);
    outside.engine({ elements: [star, text], state: editing(text) });
    expect(outside.get("t").groupIds).toEqual([]);

    const old = { ...opened(180, 190), text: "قبلی", originalText: "قبلی" } as HbElement;
    const existing = setup();
    existing.engine({ elements: [star, old], state: editing(old) });
    expect(existing.get("t")).toBe(old);
    expect(existing.api.updateScene).not.toHaveBeenCalled();
  });

  it("★ حینِ نوشتن با هر سطرِ تازه وسط می‌مانَد", () => {
    const board = setup();
    const text = opened(180, 190);
    board.engine({ elements: [star, text], state: editing(text) });
    const { y } = board.get("t");
    board.engine({ elements: patch(board.all(), "t", { originalText: "دو سطر", height: 50 }) });
    expect(board.get("t").y).toBeCloseTo(y - 12.5);
    // وسط که هست چیزی نوشته نمی‌شود، وگرنه هر خبرِ موتور یک نوشتنِ تازه می‌ساخت.
    const writes = board.api.updateScene.mock.calls.length;
    board.engine({});
    expect(board.api.updateScene).toHaveBeenCalledTimes(writes);
  });

  it("★ نوشتن که تمام شد شکل و نوشته با هم انتخاب‌اند، مثلِ مستطیل", () => {
    const board = labelled();
    const [pair] = board.get("star").groupIds;
    expect(board.state()).toMatchObject({
      selectedElementIds: { star: true, t: true },
      selectedGroupIds: { [pair!]: true },
    });
  });

  it("کاربری که با کلیک جای دیگر تمامش کرده انتخابش عوض نمی‌شود", () => {
    const board = setup();
    const text = opened(180, 190);
    board.engine({ elements: [star, text], state: editing(text) });
    board.engine({ state: { ...editing(null), selectedElementIds: { other: true } } });
    expect(board.state()["selectedElementIds"]).toEqual({ other: true });
  });

  it("★ چیزی نوشته نشد: ستاره دوباره تنهاست", () => {
    const board = setup();
    const text = opened(180, 190);
    board.engine({ elements: [star, text], state: editing(text) });
    board.engine({
      elements: patch(board.all(), "t", { isDeleted: true }),
      state: editing(null),
    });
    expect(board.get("star").groupIds).toEqual([]);
  });

  it("★ دوبار کلیک روی شکلِ نوشته‌دار همان نوشته را باز می‌کند، نه یک نوشته‌ی دوم", async () => {
    const board = labelled();
    expect(board.doubleClick(200, 130)).toBe(false); // به موتور نرسید
    expect(board.state()["selectedElementIds"]).toEqual({ t: true });
    await vi.waitFor(() => expect(board.keys).toEqual(["Enter"]));
  });

  it("دوبار کلیکِ معمولی به موتور می‌رسد", () => {
    expect(setup().doubleClick(200, 200)).toBe(true); // ستاره‌ی بی‌نوشته
    expect(labelled().doubleClick(20, 20)).toBe(true); // بیرون
  });

  it.each([{ selecting: false }, { canEdit: false }])(
    "با ابزارِ دیگر یا بدونِ اجازه‌ی ویرایش کاری ندارد: %o",
    (options) => {
      const board = setup(options);
      const from = labelled();
      board.engine({ elements: from.all() });
      expect(board.doubleClick(200, 200)).toBe(true);
      expect(board.api.updateScene).not.toHaveBeenCalled();
    },
  );
});
