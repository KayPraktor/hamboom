import { useEffect, useRef } from "react";

import { errorMessage } from "../api/error-message.ts";
import { BoardChoices, TeamSelect } from "./BoardChoices.tsx";
import { useNewBoard } from "./use-new-board.ts";

/**
 * «بوردِ جدید» — بوردِ خالی یا یکی از قالب‌های آماده (M7 گامِ ۴٫۶).
 *
 * ★ `<dialog>` با `showModal`: حبسِ فوکوس، Esc و پس‌زمینه را مرورگر می‌دهد. اگر فهرستِ قالب‌ها نرسد (یا منتشر نشده باشد) بوردِ خالی
 * همچنان ساختنی است؛ قالب امکانِ اضافه است، نه شرطِ ساختن.
 */
export function NewBoardDialog({
  initialTeamId,
  onClose,
  onCreated,
}: {
  /** فضایی که پیش از باز شدنِ گالری انتخاب شده بود. */
  initialTeamId?: string;
  onClose: () => void;
  onCreated: (boardId: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const newBoard = useNewBoard(onCreated, initialTeamId);
  const { templates, create } = newBoard;
  const failure = create.error ?? templates.error;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog !== null && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="new-board"
      aria-labelledby="new-board-title"
      onClose={onClose}
      onClick={(e) => {
        // پس‌زمینه جزوِ خودِ dialog است؛ محتوا در `new-board__inner` است و کلیکش به این‌جا نمی‌رسد.
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div className="new-board__inner">
        <header className="new-board__head">
          <h2 id="new-board-title">بوردِ جدید</h2>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => ref.current?.close()}
          >
            بستن
          </button>
        </header>

        {failure !== null && (
          <p className="field-error" role="alert">
            {errorMessage(failure)}
          </p>
        )}
        {templates.isError && (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            disabled={templates.isFetching}
            onClick={() => void templates.refetch()}
          >
            تلاشِ دوباره برای گرفتنِ قالب‌ها
          </button>
        )}

        <TeamSelect newBoard={newBoard} />

        <BoardChoices newBoard={newBoard} className="template-grid" described />
        {templates.isPending && <p className="new-board__hint">در حال گرفتنِ قالب‌ها…</p>}
        {create.isPending && (
          <p className="new-board__hint" role="status">
            در حال ساختِ بورد…
          </p>
        )}
      </div>
    </dialog>
  );
}
