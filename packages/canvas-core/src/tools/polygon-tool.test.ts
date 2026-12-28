import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { HbElement, HbLinearElement } from "@hamboom/shared-types";
import { describe, expect, it, vi } from "vitest";

import { createFrame } from "../elements/frame";
import type { HbPolygonKind } from "../elements/polygon";
import { createPolygonTool } from "./polygon-tool";

function setup({ zoom = 1, scene = [] as HbElement[] } = {}) {
  let elements: unknown[] = scene;
  const updateScene = vi.fn((data: { elements?: unknown[] }) => {
    if (data.elements) elements = data.elements;
  });
  const api = {
    getSceneElements: () => elements,
    getAppState: () => ({
      scrollX: 0,
      scrollY: 0,
      zoom: { value: zoom },
      offsetLeft: 0,
      offsetTop: 0,
      currentItemStrokeColor: "#1e1e1e",
      currentItemBackgroundColor: "transparent",
      currentItemStrokeWidth: 2,
    }),
    updateScene,
    setActiveTool: vi.fn(),
    setCursor: vi.fn(),
    resetCursor: vi.fn(),
  };

  const root = document.createElement("div");
  const canvas = root.appendChild(document.createElement("div"));
  canvas.className = "excalidraw";
  const outside = root.appendChild(document.createElement("div"));

  let kind: HbPolygonKind = "triangle";
  const onPreview = vi.fn();
  const onCreated = vi.fn();
  const tool = createPolygonTool({
    api: api as unknown as ExcalidrawImperativeAPI,
    authorId: "u_1",
    getPolygon: () => kind,
    onPreview,
    onCreated,
    root,
  });

  const send = (type: string, x: number, y: number, init: MouseEventInit = {}, on = canvas) => {
    const event = new MouseEvent(type, {
      clientX: x,
      clientY: y,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    on.dispatchEvent(event);
    return event;
  };
  const drag = (from: [number, number], to: [number, number], init: MouseEventInit = {}) => {
    send("pointerdown", ...from, init);
    send("pointermove", ...to, init);
    send("pointerup", ...to, init);
  };
  return {
    tool,
    send,
    drag,
    outside,
    onPreview,
    onCreated,
    updateScene,
    pick: (next: HbPolygonKind) => (kind = next),
    made: () => (elements as HbLinearElement[]).filter(({ type }) => type === "line"),
  };
}

/** کادرِ عنصر در صحنه؛ `x` و `y`ِ خودش نقطه‌ی اولِ مسیر است. */
function boxOf({ x, y, points }: HbLinearElement) {
  const xs = points.map(([dx]) => x + dx);
  const ys = points.map(([, dy]) => y + dy);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

describe("createPolygonTool", () => {
  it("★ با یک کشیدن یک شکل می‌سازد، انتخابش می‌کند و خودش خاموش می‌شود", () => {
    const s = setup();
    s.tool.activate();
    s.drag([100, 100], [260, 200]);

    const [shape, ...more] = s.made();
    expect(more).toEqual([]);
    expect(boxOf(shape!)).toEqual([100, 100, 260, 200]);
    expect(s.updateScene).toHaveBeenCalledTimes(1);
    expect(s.updateScene.mock.lastCall![0]).toMatchObject({
      appState: { selectedElementIds: { [shape!.id]: true } },
      captureUpdate: "IMMEDIATELY",
    });
    expect(s.onCreated).toHaveBeenCalledTimes(1);
    expect(s.tool.isActive()).toBe(false);
  });

  it("ظاهرش همان شکلِ بعدیِ خودِ موتور است", () => {
    const s = setup();
    s.tool.activate();
    s.drag([0, 0], [100, 100]);
    expect(s.made()[0]).toMatchObject({
      strokeColor: "#1e1e1e",
      backgroundColor: "transparent",
      strokeWidth: 2,
      roughness: 0,
    });
  });

  it("از هر گوشه‌ای می‌شود کشید؛ شکل وارونه نمی‌شود", () => {
    const s = setup();
    s.tool.activate();
    s.drag([260, 200], [100, 100]);
    const shape = s.made()[0]!;
    expect(boxOf(shape)).toEqual([100, 100, 260, 200]);
    // رأسِ مثلث بالاست.
    expect([shape.x, shape.y]).toEqual([180, 100]);
  });

  it("با Shift پهنا و بلندی یکی می‌شود، به همان سمتی که کشیده شده", () => {
    const s = setup();
    s.tool.activate();
    s.drag([200, 200], [140, 60], { shiftKey: true });
    expect(boxOf(s.made()[0]!)).toEqual([60, 60, 200, 200]);
  });

  it("با بزرگ‌نمایی اندازه به واحدِ صحنه است", () => {
    const s = setup({ zoom: 2 });
    s.tool.activate();
    s.drag([100, 100], [300, 200]);
    expect(boxOf(s.made()[0]!)).toEqual([50, 50, 150, 100]);
  });

  it("★ حینِ کشیدن فقط پیش‌نمایش هست و بعدش پاک می‌شود", () => {
    const s = setup();
    s.pick("hexagon");
    s.tool.activate();
    s.send("pointerdown", 0, 0);
    s.send("pointermove", 100, 80);
    expect(s.made()).toEqual([]);
    const { path, color, width } = s.onPreview.mock.lastCall![0];
    expect(path).toHaveLength(7);
    expect([color, width]).toEqual(["#1e1e1e", 2]);
    s.send("pointerup", 100, 80);
    expect(s.onPreview.mock.lastCall).toEqual([null]);
    expect(s.made()).toHaveLength(1);
  });

  it("کلیکِ بی‌حرکت چیزی نمی‌سازد و ابزار روشن می‌مانَد", () => {
    const s = setup();
    s.tool.activate();
    s.drag([100, 100], [102, 101]);
    expect(s.made()).toEqual([]);
    expect(s.onCreated).not.toHaveBeenCalled();
    expect(s.tool.isActive()).toBe(true);
  });

  it.each([
    ["لغوِ لمس", (s: ReturnType<typeof setup>) => s.send("pointercancel", 90, 90)],
    ["عوض‌کردنِ ابزار", (s: ReturnType<typeof setup>) => s.tool.deactivate()],
  ])("%s وسطِ کشیدن همه را دور می‌ریزد", (_name, stop) => {
    const s = setup();
    s.tool.activate();
    s.send("pointerdown", 0, 0);
    s.send("pointermove", 90, 90);
    stop(s);
    s.send("pointerup", 90, 90);
    expect(s.made()).toEqual([]);
    expect(s.onPreview.mock.lastCall).toEqual([null]);
  });

  it("کلیکِ خودش به موتور نمی‌رسد؛ کلیکِ بیرون از بوم، دکمه‌ی راست و ابزارِ خاموش می‌رسند", () => {
    const s = setup();
    expect(s.send("pointerdown", 0, 0).defaultPrevented).toBe(false);
    s.tool.activate();
    expect(s.send("pointerdown", 0, 0, { button: 2 }).defaultPrevented).toBe(false);
    expect(s.send("pointerdown", 0, 0, {}, s.outside).defaultPrevented).toBe(false);
    expect(s.send("pointerdown", 0, 0).defaultPrevented).toBe(true);
  });

  it("★ شکلی که داخلِ فریم کشیده شود مالِ همان فریم است و با آن جابه‌جا می‌شود", () => {
    const frame = createFrame({ x: 0, y: 0, width: 400, height: 300, name: "", authorId: "u_1" });
    const s = setup({ scene: [frame] });
    s.tool.activate();
    s.drag([50, 50], [150, 150]);
    s.tool.activate();
    s.drag([500, 50], [600, 150]);
    expect(s.made().map(({ frameId }) => frameId)).toEqual([frame.id, null]);
  });

  it("بعد از `destroy` دیگر گوش نمی‌دهد", () => {
    const s = setup();
    s.tool.activate();
    s.tool.destroy();
    s.drag([0, 0], [100, 100]);
    expect(s.made()).toEqual([]);
  });
});
