import { useEffect, useRef, useState, type ReactNode } from "react";

import { errorMessage } from "../api/error-message.ts";
import { useSession } from "../auth/session-context.ts";
import { useCreateBoard, useTemplates } from "./boards-queries.ts";
import { templateThumbnail } from "./template-thumbnails.ts";

/**
 * «بوردِ جدید» — بوردِ خالی یا یکی از قالب‌های آماده (M7 گامِ ۴٫۶).
 *
 * ★ `<dialog>` با `showModal`: حبسِ فوکوس، Esc و پس‌زمینه را مرورگر می‌دهد. اگر فهرستِ قالب‌ها نرسد (یا منتشر نشده باشد) بوردِ خالی
 * همچنان ساختنی است؛ قالب امکانِ اضافه است، نه شرطِ ساختن.
 */
export function NewBoardDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (boardId: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const templates = useTemplates();
  const create = useCreateBoard();
  const { teams } = useSession();
  const [teamId, setTeamId] = useState("");

  useEffect(() => {
    const dialog = ref.current;
    if (dialog !== null && !dialog.open) dialog.showModal();
  }, []);

  const start = (templateId?: string) => {
    create.mutate(
      { ...(templateId && { templateId }), ...(teamId && { teamId }) },
      { onSuccess: (board) => onCreated(board.id) },
    );
  };
  const failure = create.error ?? templates.error;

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

        {teams.length > 1 && (
          <label className="new-board__team">
            فضای بورد
            <select
              className="input input--sm select"
              value={teamId || teams[0]!.id}
              onChange={(e) => setTeamId(e.target.value)}
            >
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <ul className="template-grid">
          <Choice
            title="بوردِ خالی"
            description="از صفر شروع کنید."
            disabled={create.isPending}
            onChoose={() => start()}
          >
            <span className="template-card__blank">+</span>
          </Choice>
          {templates.data?.map((t) => (
            <Choice
              key={t.id}
              title={t.title}
              description={t.description}
              disabled={create.isPending}
              onChoose={() => start(t.id)}
            >
              <Thumbnail slug={t.slug} />
            </Choice>
          ))}
        </ul>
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

function Choice({
  title,
  description,
  disabled,
  onChoose,
  children,
}: {
  title: string;
  description: string;
  disabled: boolean;
  onChoose: () => void;
  children: ReactNode;
}) {
  return (
    <li>
      <button type="button" className="template-card" disabled={disabled} onClick={onChoose}>
        <span className="template-card__image" aria-hidden="true">
          {children}
        </span>
        <span className="template-card__title">{title}</span>
        <span className="template-card__text">{description}</span>
      </button>
    </li>
  );
}

function Thumbnail({ slug }: { slug: string }) {
  const src = templateThumbnail(slug);
  return src === undefined ? null : <img src={src} alt="" loading="lazy" decoding="async" />;
}
