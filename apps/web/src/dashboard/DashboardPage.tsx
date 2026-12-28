import { formatJalaliRecent } from "@hamboom/i18n";
import type { BoardSummary } from "@hamboom/shared-types";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { errorMessage } from "../api/error-message.ts";
import { BoardCardMenu } from "./BoardCardMenu.tsx";
import { BoardThumb } from "./BoardThumb.tsx";
import type { BoardsFilter } from "./boards-queries.ts";
import { useBoards, useMoreBoards, useRestoreBoard, useToggleFavorite } from "./boards-queries.ts";
import { FolderNav } from "./FolderNav.tsx";
import { NewBoardDialog } from "./NewBoardDialog.tsx";
import { QuickStart } from "./QuickStart.tsx";
import {
  filterForSelection,
  headingForSelection,
  isTrashView,
  type Selection,
} from "./selection.ts";

/**
 * داشبورد — ریلِ پیمایش (همه/نشان‌شده/سطل + فولدرهای هر تیم) کنارِ فهرستِ بورد.
 * انتخاب → فیلترِ `GET /boards`؛ نمای سطل کارت‌ها را «بازیابی» می‌کند، بقیه منوی جابه‌جایی/حذف دارند.
 */
export function DashboardPage() {
  const [selection, setSelection] = useState<Selection>({ kind: "all" });
  const [q, setQ] = useState("");

  const trash = isTrashView(selection);
  const searching = q.trim().length > 0;
  const filter: BoardsFilter = {
    ...filterForSelection(selection),
    ...(searching ? { q: q.trim() } : {}),
  };

  const boards = useBoards(filter);
  const more = useMoreBoards(boards);
  const [gallery, setGallery] = useState<{ teamId: string } | null>(null);
  const navigate = useNavigate();
  const openBoard = (boardId: string) => void navigate({ to: "/b/$boardId", params: { boardId } });

  return (
    <div className="dashboard-layout dashboard-layout--wide">
      <FolderNav selection={selection} onSelect={setSelection} />

      <div className="dashboard">
        <div className="dashboard__bar">
          <h1>{headingForSelection(selection)}</h1>
          <div className="dashboard__actions">
            <input
              className="input"
              type="search"
              placeholder="جستجوی بورد…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="جستجوی بورد"
            />
            {!trash && (
              <button
                type="button"
                className="btn btn--primary"
                aria-haspopup="dialog"
                onClick={() => setGallery({ teamId: "" })}
              >
                بوردِ جدید
              </button>
            )}
          </div>
        </div>

        {gallery && (
          <NewBoardDialog
            initialTeamId={gallery.teamId}
            onClose={() => setGallery(null)}
            onCreated={openBoard}
          />
        )}

        {selection.kind === "all" && !searching && (
          <QuickStart onCreated={openBoard} onShowAll={(teamId) => setGallery({ teamId })} />
        )}

        {boards.isPending ? (
          <div className="loader">در حال بارگذاری…</div>
        ) : boards.isLoadingError ? (
          <p className="field-error" role="alert">
            {errorMessage(boards.error)}
          </p>
        ) : (
          <>
            {boards.data.length === 0 ? (
              <EmptyState selection={selection} searching={searching} />
            ) : (
              <ul className="board-grid">
                {boards.data.map((board) =>
                  trash ? (
                    <TrashCard key={board.id} board={board} />
                  ) : (
                    <BoardCard key={board.id} board={board} />
                  ),
                )}
              </ul>
            )}
            {boards.isError && (
              <p className="field-error" role="alert">
                {errorMessage(boards.error)}
              </p>
            )}
            {boards.hasNextPage && (
              <button
                type="button"
                className="btn btn--ghost dashboard__more"
                disabled={more.isPending}
                onClick={() => more.mutate()}
              >
                {more.isPending ? "در حال بارگذاری…" : "نمایشِ بوردهای بیشتر"}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function BoardCard({ board }: { board: BoardSummary }) {
  const toggleFavorite = useToggleFavorite();
  const [menuOpen, setMenuOpen] = useState(false);
  // فقط editor+ می‌تواند جابه‌جا/حذف کند — برای viewer/commenter منو خالی است، پس دکمه هم نه.
  const canManage = board.myRole === "owner" || board.myRole === "editor";

  return (
    <li className="board-card">
      <Link to="/b/$boardId" params={{ boardId: board.id }} className="board-card__open">
        <BoardThumb board={board} />
        <div className="board-card__body">
          <span className="board-card__title">{board.title || "بدونِ عنوان"}</span>
          <span className="board-card__meta">
            آخرین تغییر: {formatJalaliRecent(new Date(board.lastActivityAt))}
          </span>
        </div>
      </Link>
      <div className="board-card__actions">
        <button
          type="button"
          className={board.isFavorite ? "star star--on" : "star"}
          disabled={toggleFavorite.isPending}
          aria-label={board.isFavorite ? "برداشتن نشان" : "نشان‌کردن"}
          aria-pressed={board.isFavorite}
          onClick={() => toggleFavorite.mutate({ id: board.id, isFavorite: board.isFavorite })}
        >
          {board.isFavorite ? "★" : "☆"}
        </button>
        {canManage && (
          <div className="board-card__menu-wrap">
            <button
              type="button"
              className="board-card__menu-btn"
              aria-label="گزینه‌های بورد"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              ⋯
            </button>
            {menuOpen && <BoardCardMenu board={board} onClose={() => setMenuOpen(false)} />}
          </div>
        )}
      </div>
    </li>
  );
}

function TrashCard({ board }: { board: BoardSummary }) {
  const restore = useRestoreBoard();
  return (
    <li className="board-card board-card--trashed">
      <BoardThumb board={board} />
      <div className="board-card__body">
        <span className="board-card__title">{board.title || "بدونِ عنوان"}</span>
        {/* ★ M6 فاز ۳ (ارثیه‌ی M3/M5-D9): سیاستِ سطل = ۳۰ روز (`TRASH_RETENTION_DAYS`، تصمیمِ مالک). */}
        <span className="board-card__meta">حذف‌شده — بعد از ۳۰ روز برای همیشه پاک می‌شود</span>
      </div>
      <button
        type="button"
        className="btn btn--ghost btn--sm board-card__restore"
        disabled={restore.isPending}
        onClick={() => restore.mutate(board.id)}
      >
        {restore.isPending ? "…" : "بازیابی"}
      </button>
    </li>
  );
}

function EmptyState({ selection, searching }: { selection: Selection; searching: boolean }) {
  if (searching) return <div className="empty-state">بوردی با این جستجو پیدا نشد.</div>;
  const message =
    selection.kind === "favorites"
      ? "هنوز بوردی را نشان نکرده‌اید."
      : selection.kind === "trash"
        ? "سطلِ بازیافت خالی است."
        : selection.kind === "folder"
          ? "این فولدر خالی است. با منوی «⋯» یک بورد را به این‌جا بیاورید."
          : "هنوز بوردی نساخته‌اید. برای شروع یکی از گزینه‌های بالا را انتخاب کنید.";
  return <div className="empty-state">{message}</div>;
}
