import { createUndoScope, LocalOrigin } from "@hamboom/canvas-sync";
import { expect, it, vi } from "vitest";
import * as Y from "yjs";

import { watchUndo } from "./undo-state.ts";

// خودِ پکیج موتور را هم بار می‌کند که در jsdom بالا نمی‌آید؛ این همان دسته‌ی undoِ واقعی است.
vi.mock("@hamboom/canvas-sync", async () => ({
  ...(await import("../../../../packages/canvas-sync/src/undo.ts")),
  ...(await import("../../../../packages/canvas-sync/src/emit-local.ts")),
}));

it("★ دکمه‌های واگرد و ازنو دنبالِ تاریخچه‌ی واقعی می‌روند، و کارِ همتا چیزی را روشن نمی‌کند", () => {
  const doc = new Y.Doc();
  const scope = createUndoScope(doc);
  const onChange = vi.fn();
  const stop = watchUndo(doc, scope, onChange);
  const last = () => onChange.mock.lastCall?.[0];
  const put = (key: string, origin: unknown) =>
    doc.transact(() => doc.getMap("elements").set(key, key), origin);
  expect(last()).toEqual({ canUndo: false, canRedo: false });

  onChange.mockClear();
  put("theirs", "remote");
  expect(onChange).not.toHaveBeenCalled();

  put("mine", new LocalOrigin("g1"));
  expect(last()).toEqual({ canUndo: true, canRedo: false });
  scope.undo();
  expect(last()).toEqual({ canUndo: false, canRedo: true });
  scope.redo();
  expect(last()).toEqual({ canUndo: true, canRedo: false });

  stop();
  expect(last()).toEqual({ canUndo: false, canRedo: false });
  onChange.mockClear();
  scope.undo();
  expect(onChange).not.toHaveBeenCalled();
});
