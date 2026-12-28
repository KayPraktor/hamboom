import { errorMessage } from "../api/error-message.ts";
import { BoardChoices, TeamSelect } from "./BoardChoices.tsx";
import { useNewBoard } from "./use-new-board.ts";

/**
 * نوارِ «شروعِ بوردِ تازه» در خودِ صفحه‌ی اول: بوردِ خالی و قالب‌ها با یک کلیک.
 *
 * توضیحِ هر قالب و «تلاشِ دوباره» در گالری (`NewBoardDialog`) است؛ اگر قالب‌ها نرسند این‌جا فقط بوردِ خالی می‌مانَد.
 */
export function QuickStart({
  onCreated,
  onShowAll,
}: {
  onCreated: (boardId: string) => void;
  onShowAll: (teamId: string) => void;
}) {
  const newBoard = useNewBoard(onCreated);
  const { create, teamId } = newBoard;

  return (
    <section className="quick-start" aria-labelledby="quick-start-title">
      <header className="quick-start__head">
        <h2 id="quick-start-title">شروعِ بوردِ تازه</h2>
        <TeamSelect newBoard={newBoard} />
        <button
          type="button"
          className="btn btn--ghost btn--sm quick-start__all"
          aria-haspopup="dialog"
          onClick={() => onShowAll(teamId)}
        >
          همه‌ی قالب‌ها
        </button>
      </header>
      {create.isError && (
        <p className="field-error" role="alert">
          {errorMessage(create.error)}
        </p>
      )}
      <BoardChoices newBoard={newBoard} className="quick-start__row" />
    </section>
  );
}
