import type { UndoScope } from "@hamboom/canvas-sync";
import type * as Y from "yjs";

export interface UndoState {
  canUndo: boolean;
  canRedo: boolean;
}

export const NOTHING_TO_UNDO: UndoState = { canUndo: false, canRedo: false };

/**
 * خبر می‌دهد چیزی برای واگرد یا ازنو هست یا نه، یک بار همان اول و بعد فقط وقتی عوض شود.
 *
 * دسته‌ی undo رویدادی ندارد، ولی تاریخچه‌اش فقط با تراکنشِ سند عوض می‌شود. `afterTransactionCleanup` است و نه `afterTransaction`، چون
 * خودِ `Y.UndoManager` روی دومی گوش می‌دهد و پیش از آن هنوز ورودیِ تازه را ندارد.
 */
export function watchUndo(
  doc: Y.Doc,
  scope: Pick<UndoScope, "canUndo" | "canRedo">,
  onChange: (state: UndoState) => void,
): () => void {
  let known: UndoState | null = null;
  const check = (): void => {
    const next = { canUndo: scope.canUndo(), canRedo: scope.canRedo() };
    if (known?.canUndo === next.canUndo && known.canRedo === next.canRedo) return;
    known = next;
    onChange(next);
  };
  check();
  doc.on("afterTransactionCleanup", check);
  return () => {
    doc.off("afterTransactionCleanup", check);
    onChange(NOTHING_TO_UNDO);
  };
}
