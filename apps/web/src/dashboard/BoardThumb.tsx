import type { BoardSummary } from "@hamboom/shared-types";

import { useSession } from "../auth/session-context.ts";
import { noteLetter, noteTone } from "./board-note.ts";
import { useBoardPreview } from "./boards-queries.ts";

/**
 * تصویرِ کوچکِ بورد روی کارت؛ تا بورد روی همین دستگاه باز نشده باشد، یک یادداشت به رنگِ خودِ همان بورد.
 *
 * فقط برای چشم است (نامِ بورد زیرش نوشته شده)، پس از دیدِ صفحه‌خوان پنهان است.
 */
export function BoardThumb({ board }: { board: BoardSummary }) {
  const { user } = useSession();
  const preview = useBoardPreview(user?.id, board.id);
  return (
    <div className="board-card__preview" aria-hidden="true">
      {preview.data ? (
        <img src={preview.data} alt="" decoding="async" />
      ) : (
        // تا جوابِ انبار نیامده خالی می‌مانَد، وگرنه هر بار اول یادداشت چشمک می‌زد و بعد تصویر می‌آمد.
        !preview.isPending && (
          <span className={`board-note board-note--${noteTone(board.id)}`}>
            {noteLetter(board.title)}
          </span>
        )
      )}
    </div>
  );
}
