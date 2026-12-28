import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { HbElement, HbLinearElement } from "@hamboom/shared-types";

import { recomputeFrameMembership } from "../elements/frame";
import { getKind, toExcalidraw } from "../elements/mapping";
import {
  createPolygon,
  type HbPolygonKind,
  type PolygonBox,
  polygonPath,
} from "../elements/polygon";
import { viewportCoordsToSceneCoords } from "../engine/coords";
import { commitGesture } from "../engine/scene-commit";

/**
 * کشیدنِ شکل‌هایی که موتور ابزارشان را ندارد ({@link createPolygon}).
 *
 * همان حسِ ابزارِ مستطیل: کشیدن از گوشه تا گوشه، `Shift` برای پهنا و بلندیِ یکی، و بعد از یک شکل برگشتن به «انتخاب». حینِ کشیدن
 * چیزی در صحنه نوشته نمی‌شود؛ پیش‌نمایش را مصرف‌کننده می‌کشد (`onPreview`). رویدادها مثلِ `sticky-tool` در فازِ capture گرفته می‌شوند.
 */

const CANVAS_ROOT = ".excalidraw";
/** کمتر از این (پیکسلِ صفحه) لرزشِ دست حینِ کلیک است، نه کشیدن. */
const MIN_DRAG = 4;

export interface PolygonPreview {
  /** مسیرِ بسته در مختصاتِ صحنه. */
  path: [number, number][];
  color: string;
  width: number;
}

export interface PolygonToolOptions {
  api: ExcalidrawImperativeAPI;
  authorId: string;
  /** شکلِ بعدی. تابع است تا انتخاب در نوار بلافاصله اثر کند. */
  getPolygon: () => HbPolygonKind;
  /** `null` یعنی پیش‌نمایش پاک شود. */
  onPreview?: (preview: PolygonPreview | null) => void;
  onCreated?: (element: HbLinearElement) => void;
  root?: Document | HTMLElement;
}

export interface PolygonTool {
  activate(): void;
  deactivate(): void;
  isActive(): boolean;
  destroy(): void;
}

export function createPolygonTool(options: PolygonToolOptions): PolygonTool {
  const { api, authorId, getPolygon, onPreview, onCreated } = options;
  const root = options.root ?? document;

  let active = false;
  let start: { clientX: number; clientY: number } | null = null;

  const toScene = (at: { clientX: number; clientY: number }) =>
    viewportCoordsToSceneCoords(at, api.getAppState());

  const boxTo = (event: PointerEvent): PolygonBox => {
    const from = toScene(start!);
    const to = toScene(event);
    let [dx, dy] = [to.x - from.x, to.y - from.y];
    if (event.shiftKey) {
      const side = Math.max(Math.abs(dx), Math.abs(dy));
      [dx, dy] = [dx < 0 ? -side : side, dy < 0 ? -side : side];
    }
    return {
      x: Math.min(from.x, from.x + dx),
      y: Math.min(from.y, from.y + dy),
      width: Math.abs(dx),
      height: Math.abs(dy),
    };
  };

  /** همان رنگ و ضخامتی که موتور به شکلِ بعدیِ خودش می‌دهد، تا مثلث کنارِ مستطیل غریبه نباشد. */
  const look = () => {
    const state = api.getAppState();
    return {
      strokeColor: state.currentItemStrokeColor,
      backgroundColor: state.currentItemBackgroundColor,
      strokeWidth: state.currentItemStrokeWidth,
    };
  };

  const stop = () => {
    if (!start) return;
    start = null;
    onPreview?.(null);
  };

  const take = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const onPointerDown = (event: PointerEvent) => {
    if (!active || event.button !== 0) return;
    if (!(event.target as Element | null)?.closest?.(CANVAS_ROOT)) return;
    take(event);
    // انگشتِ دوم شکلِ نیمه‌کاره را از نو شروع نمی‌کند.
    start ??= { clientX: event.clientX, clientY: event.clientY };
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!start) return;
    take(event);
    const { strokeColor, strokeWidth } = look();
    onPreview?.({
      path: polygonPath(getPolygon(), boxTo(event)),
      color: strokeColor,
      width: strokeWidth,
    });
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!start) return;
    take(event);
    const moved = Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY);
    const box = boxTo(event);
    stop();
    if (moved < MIN_DRAG) return;

    const drawn = createPolygon({ polygon: getPolygon(), ...box, ...look(), authorId });
    const scene = api.getSceneElements() as unknown as HbElement[];
    const frames = scene.filter((element) => getKind(element) === "frame");
    const element = recomputeFrameMembership([...frames, drawn]).at(-1) as HbLinearElement;
    commitGesture(api, [...scene, toExcalidraw(element)], { select: [element.id] });
    deactivate();
    onCreated?.(element);
  };

  const activate = () => {
    active = true;
    api.setActiveTool({ type: "selection" });
    api.setCursor("crosshair");
  };
  const deactivate = () => {
    active = false;
    stop();
    api.resetCursor();
  };

  const listeners = {
    pointerdown: onPointerDown,
    pointermove: onPointerMove,
    pointerup: onPointerUp,
    pointercancel: stop,
  };
  for (const [type, listener] of Object.entries(listeners)) {
    root.addEventListener(type, listener as EventListener, { capture: true });
  }

  return {
    activate,
    deactivate,
    isActive: () => active,
    destroy: () => {
      deactivate();
      for (const [type, listener] of Object.entries(listeners)) {
        root.removeEventListener(type, listener as EventListener, { capture: true });
      }
    },
  };
}
