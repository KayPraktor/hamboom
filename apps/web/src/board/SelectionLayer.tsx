import { commitGesture } from "@hamboom/canvas-core";
import type { HbElement } from "@hamboom/shared-types";
import { useEffect, useState, useSyncExternalStore } from "react";

import { copySelection, pasteAt } from "./board-clipboard.ts";
import { type BoardMenuAction, boardMenuItems } from "./board-menu-items.ts";
import { BoardContextMenu } from "./BoardContextMenu.tsx";
import { engineRoot, runEngineAction } from "./engine-keys.ts";
import type { Edges } from "./place-box.ts";
import type { SceneSignal } from "./scene-signal.ts";
import {
  isPolygonWithText,
  restyle,
  selectionBounds,
  selectionLook,
  type StyleChange,
} from "./selection-style.ts";
import { SelectionBar } from "./SelectionBar.tsx";
import { layoutText } from "./text-layout.ts";
import { type CanvasApi, useCanvasSelection } from "./use-canvas-selection.ts";
import { usePolygonText } from "./use-polygon-text.ts";

export interface SelectionLayerProps {
  api: CanvasApi;
  pane: HTMLElement;
  scene: SceneSignal;
  /** نقطه‌ی صحنه ⇒ پیکسلِ همین لایه؛ با هر جابه‌جاییِ نما تابعِ تازه می‌آید. */
  project: (sceneX: number, sceneY: number) => { x: number; y: number };
  insets: Edges;
  /** ابزارِ روشن «انتخاب» است. */
  selecting: boolean;
  readOnly: boolean;
  /** صحنه را ما نوشتیم؛ موتور برای نوشتنِ برنامه‌ای خبر نمی‌دهد. */
  onEdited: () => void;
  onFit: () => void;
  onNotice: (message: string) => void;
}

interface OpenMenu {
  on: "element" | "canvas";
  at: { x: number; y: number };
  /** جایی که «چسباندن» می‌چسبانَد. */
  pasteAt: { x: number; y: number };
}

/** نوارِ بالای چیزِ انتخاب‌شده و منوی راست‌کلیک. */
export function SelectionLayer({
  api,
  pane,
  scene,
  project,
  insets,
  selecting,
  readOnly,
  onEdited,
  onFit,
  onNotice,
}: SelectionLayerProps) {
  useSyncExternalStore(scene.subscribe, scene.version);
  const selection = useCanvasSelection(api);
  const pressed = usePressed(pane);
  usePolygonText({ api, pane, selecting, canEdit: !readOnly, onEdited });
  const [menu, setMenu] = useState<OpenMenu | null>(null);

  // موتور خودش پیدا می‌کند زیرِ کلیک چیست و انتخابش می‌کند؛ ما فقط منوی انگلیسی‌اش را با مالِ خودمان عوض می‌کنیم (`app.css` آن را پنهان می‌کند).
  const engineMenu = selection.menu;
  useEffect(() => {
    if (engineMenu === null) return;
    const at = { x: engineMenu.left, y: engineMenu.top };
    const onElement = engineMenu.items.some(
      (item) => typeof item === "object" && item?.name === "copy",
    );
    setMenu({ on: onElement ? "element" : "canvas", at, pasteAt: at });
  }, [engineMenu]);

  const ids = new Set(selection.ids);
  // همان اشیای خودِ صحنه: `HbElement` زیرمجموعه‌ی آن‌هاست، پس چیزی تبدیل نمی‌شود و چیزی هم از دست نمی‌رود.
  const readScene = () => api.getSceneElementsIncludingDeleted() as unknown as HbElement[];
  const elements = readScene();
  const look = ids.size > 0 ? selectionLook(elements, ids) : null;
  const bounds = look && selectionBounds(elements, ids);
  const paneSize = () => pane.getBoundingClientRect();

  const change = (what: StyleChange) => {
    // دوباره خوانده می‌شود: از رندرِ قبلی تا این کلیک شاید همکار چیزی را عوض کرده باشد.
    const now = readScene();
    const next = restyle(now, ids, what, layoutText);
    if (next === now) return;
    commitGesture(api, next);
    onEdited();
  };

  const focusCanvas = () => engineRoot(pane)?.focus({ preventScroll: true });

  /** کپی، چسباندن و کلیدهای موتور همه فوکوس را روی خودِ بوم می‌خواهند؛ منو با بسته‌شدنش آن را برمی‌گردانَد. */
  const run = (action: BoardMenuAction) => {
    if (action === "copy") {
      copySelection(pane).catch(() => onNotice("مرورگر نگذاشت کپی شود؛ Ctrl+C را بزن."));
    } else if (action === "paste") {
      const { left, top } = paneSize();
      const { x, y } = menu!.pasteAt;
      pasteAt(pane, left + x, top + y).catch(() =>
        onNotice("مرورگر نگذاشت چسبانده شود؛ Ctrl+V را بزن."),
      );
    } else if (action === "fit") onFit();
    else runEngineAction(pane, action);
  };

  const items = menu
    ? boardMenuItems({
        on: menu.on,
        readOnly,
        locked: look?.locked ?? false,
        canGroup: look?.canGroup ?? false,
        // شکل و نوشته‌ی داخلش هم برای موتور گروه‌اند، ولی برای کاربر یک چیز.
        canUngroup: selection.hasGroup && !isPolygonWithText(elements, ids),
      })
    : [];

  /** گوشه‌ی کادر در صحنه ⇒ پیکسل. */
  const target = (): Edges => {
    const start = project(bounds!.left, bounds!.top);
    const end = project(bounds!.right, bounds!.bottom);
    return { left: start.x, top: start.y, right: end.x, bottom: end.y };
  };

  return (
    <>
      {look && bounds && selecting && !readOnly && !selection.busy && !pressed && (
        <SelectionBar
          // با انتخابِ چیزِ دیگر، انتخابگرِ بازمانده از قبلی بسته می‌شود.
          key={selection.ids.join()}
          look={look}
          target={target()}
          paneSize={paneSize}
          insets={insets}
          onChange={change}
          onUnlock={() => {
            focusCanvas();
            run("toggleLock");
          }}
          onMore={(at) => {
            const { width, height } = paneSize();
            setMenu({ on: "element", at, pasteAt: { x: width / 2, y: height / 2 } });
          }}
        />
      )}
      {menu && items.length > 0 && (
        <BoardContextMenu
          // راست‌کلیکِ تازه جای تازه و فوکوسِ تازه می‌خواهد.
          key={`${menu.at.x},${menu.at.y},${menu.on}`}
          items={items}
          at={menu.at}
          paneSize={paneSize}
          onPick={run}
          onClose={() => {
            setMenu(null);
            focusCanvas();
          }}
        />
      )}
    </>
  );
}

/**
 * دکمه‌ی اصلیِ ماوس (یا انگشت) روی بوم پایین است؟ بدونِ این نوار با شروعِ هر کشیدن یک لحظه می‌پرید.
 *
 * ⚠️ `cursorButton`ِ خودِ موتور به کار نمی‌آید: بعد از راست‌کلیک روی «پایین» می‌مانَد.
 */
function usePressed(pane: HTMLElement): boolean {
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    const onDown = ({ button, target }: PointerEvent) => {
      if (button === 0 && target instanceof HTMLCanvasElement) setPressed(true);
    };
    const onUp = () => setPressed(false);
    pane.addEventListener("pointerdown", onDown, { capture: true });
    window.addEventListener("pointerup", onUp, { capture: true });
    window.addEventListener("pointercancel", onUp, { capture: true });
    return () => {
      pane.removeEventListener("pointerdown", onDown, { capture: true });
      window.removeEventListener("pointerup", onUp, { capture: true });
      window.removeEventListener("pointercancel", onUp, { capture: true });
    };
  }, [pane]);
  return pressed;
}
