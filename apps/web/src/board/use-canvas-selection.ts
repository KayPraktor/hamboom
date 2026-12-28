import type { HamboomCanvasProps } from "@hamboom/canvas-core";
import { useEffect, useState } from "react";

export type CanvasApi = Parameters<NonNullable<HamboomCanvasProps["onReady"]>>[0];
type EngineState = ReturnType<CanvasApi["getAppState"]>;
type EngineMenu = NonNullable<EngineState["contextMenu"]>;

export interface CanvasSelection {
  ids: readonly string[];
  /** چیزِ انتخاب‌شده یک گروهِ کامل است، نه عضوی از آن. */
  hasGroup: boolean;
  /** کاربر وسطِ کشیدن، چرخاندن، نوشتن یا انتخاب‌کردن است. */
  busy: boolean;
  /** آخرین راست‌کلیک؛ هر بار یک شیءِ تازه. */
  menu: EngineMenu | null;
}

const on = (flags: Readonly<Record<string, boolean>> | undefined) =>
  Object.entries(flags ?? {}).flatMap(([id, set]) => (set ? [id] : []));

function read(state: EngineState): CanvasSelection {
  return {
    ids: on(state.selectedElementIds),
    hasGroup: on(state.selectedGroupIds).length > 0,
    busy: Boolean(
      state.selectedElementsAreBeingDragged ||
      state.isResizing ||
      state.isRotating ||
      state.newElement ||
      state.selectionElement ||
      state.editingTextElement ||
      state.multiElement ||
      state.editingLinearElement ||
      state.selectedLinearElement?.isDragging ||
      state.croppingElementId,
    ),
    menu: state.contextMenu ?? null,
  };
}

const isSame = (a: CanvasSelection, b: CanvasSelection) =>
  a.hasGroup === b.hasGroup &&
  a.busy === b.busy &&
  a.menu === b.menu &&
  a.ids.length === b.ids.length &&
  a.ids.every((id, at) => id === b.ids[at]);

/** انتخابِ زنده‌ی موتور. فقط وقتی واقعاً عوض شده رندر می‌کند؛ `onChange` هر فریمِ کشیدن صدا زده می‌شود. */
export function useCanvasSelection(api: CanvasApi): CanvasSelection {
  const [selection, setSelection] = useState(() => read(api.getAppState()));
  useEffect(
    () =>
      // state از خودِ رویداد خوانده می‌شود: `getAppState()` همین لحظه هنوز یک قدم عقب است.
      api.onChange((_elements, state) => {
        const next = read(state);
        setSelection((previous) => (isSame(previous, next) ? previous : next));
      }),
    [api],
  );
  return selection;
}
