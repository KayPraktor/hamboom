import { viewportCoordsToSceneCoords } from "@hamboom/canvas-core";
import type { HbElement } from "@hamboom/shared-types";
import { useEffect, useRef } from "react";

import { runEngineAction } from "./engine-keys.ts";
import {
  dropEmptyPairs,
  polygonAt,
  polygonOf,
  settleText,
  textIn,
  writeInto,
} from "./polygon-text.ts";
import type { CanvasApi } from "./use-canvas-selection.ts";

export interface PolygonTextOptions {
  api: CanvasApi;
  pane: HTMLElement;
  /** ابزارِ روشن «انتخاب» است؛ دوبار کلیک با قلم یا استیکی مالِ خودشان است. */
  selecting: boolean;
  canEdit: boolean;
  /** صحنه را ما نوشتیم؛ موتور برای نوشتنِ برنامه‌ای خبر نمی‌دهد. */
  onEdited: () => void;
}

/**
 * نوشتن داخلِ مثلث، ستاره و بقیه‌ی شکل‌های تازه، همان‌طور که موتور برای مستطیل دارد ([`polygon-text`](./polygon-text.ts)).
 *
 * نوشته‌ی تازه را خودِ موتور باز می‌کند (دوبار کلیک، ابزارِ متن، یا دو ضربه‌ی انگشت) و ما همان لحظه وسطِ شکل می‌بریمش. بازکردنِ نوشته‌ی قبلی
 * کارِ ماست: موتور با دوبار کلیک روی یک گروه فقط واردِ گروه می‌شود، و در جای خالیِ شکل نوشته‌ی دومی می‌ساخت.
 */
export function usePolygonText({ api, pane, selecting, canEdit, onEdited }: PolygonTextOptions) {
  const now = useRef({ selecting, onEdited });
  now.current = { selecting, onEdited };

  useEffect(() => {
    if (!canEdit) return;
    const readScene = () => api.getSceneElementsIncludingDeleted() as unknown as HbElement[];
    const write = (before: HbElement[], after: HbElement[]) => {
      if (after === before) return;
      // بخشی از همان ژستِ نوشتن است، نه کارِ جدا؛ تاریخچه‌ی موتور خاموش است و واگرد از سند می‌آید (ADR-035).
      api.updateScene({ elements: after as never, captureUpdate: "NEVER" });
      now.current.onEdited();
    };

    /** نوشته‌ای که الان باز است. */
    let open: string | null = null;

    const adopt = (elements: HbElement[], id: string): HbElement[] => {
      const text = elements.find((element) => element.id === id);
      const isFresh =
        text?.type === "text" &&
        text.originalText === "" &&
        text.containerId === null &&
        text.groupIds.length === 0;
      if (!isFresh) return elements;
      const others = elements.filter((element) => element !== text);
      const polygon = polygonAt(others, text.x, text.y);
      if (!polygon || textIn(elements, polygon)) return elements;
      // موتور جعبه را پیش از ما و برای متنِ آزاد باز کرده؛ بدونِ این، نوشته تا پایانِ نوشتن یک سطرِ بلند است.
      const box = pane.querySelector<HTMLTextAreaElement>("textarea.excalidraw-wysiwyg");
      if (box) Object.assign(box.style, { whiteSpace: "pre-wrap", wordBreak: "break-word" });
      return writeInto(elements, id, polygon.id, `grp_${Math.random().toString(36).slice(2, 12)}`);
    };

    const finish = (id: string, isSelected: boolean) => {
      const elements = readScene();
      const text = elements.find((element) => element.id === id);
      const [pair, outer] = text?.groupIds ?? [];
      if (!text || !pair) return;
      if (text.isDeleted) return write(elements, dropEmptyPairs(elements, pair));
      const polygon = polygonOf(elements, text);
      if (!polygon || !isSelected) return;
      api.updateScene({
        appState: {
          selectedElementIds: { [polygon.id]: true, [id]: true },
          selectedGroupIds: { [pair]: true },
          editingGroupId: outer ?? null,
        },
        captureUpdate: "NEVER",
      });
    };

    const stop = api.onChange((_elements, state) => {
      const editing = state.editingTextElement?.id ?? null;
      if (editing === null) {
        const finished = open;
        open = null;
        if (finished !== null) finish(finished, Boolean(state.selectedElementIds[finished]));
        return;
      }
      const elements = readScene();
      const isNew = editing !== open;
      open = editing;
      write(elements, isNew ? adopt(elements, editing) : settleText(elements, editing));
    });

    const onDoubleClick = (event: MouseEvent) => {
      const isPlain = !event.ctrlKey && !event.metaKey;
      if (!now.current.selecting || !isPlain || !(event.target instanceof HTMLCanvasElement))
        return;
      const { x, y } = viewportCoordsToSceneCoords(event, api.getAppState());
      const elements = readScene();
      const polygon = polygonAt(elements, x, y);
      const text = polygon && textIn(elements, polygon);
      if (!text) return;
      event.stopPropagation();
      api.updateScene({
        appState: { selectedElementIds: { [text.id]: true }, selectedGroupIds: {} },
        captureUpdate: "NEVER",
      });
      // انتخاب در موتور یک قدم بعد می‌نشیند؛ Enter پیش از آن کلِ گروه را می‌دید و کاری نمی‌کرد.
      setTimeout(() => runEngineAction(pane, "write"));
    };
    // پیش از موتور: خودش دوبار کلیک را از ریشه‌ی صفحه می‌گیرد.
    pane.addEventListener("dblclick", onDoubleClick, { capture: true });

    return () => {
      stop();
      pane.removeEventListener("dblclick", onDoubleClick, { capture: true });
    };
  }, [api, pane, canEdit]);
}
