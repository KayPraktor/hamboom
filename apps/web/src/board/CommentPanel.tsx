import { formatJalaliDateTime } from "@hamboom/i18n";
import type { Comment, CommentAnchor, CommentThread } from "@hamboom/shared-types";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { errorMessage } from "../api/error-message.ts";
import { useCommentActions, useMentionable, useReadMentions } from "./board-comments.ts";
import { bodyParts, type Person } from "./comment-text.ts";
import { CommentComposer } from "./CommentComposer.tsx";
import { useEscape } from "./use-escape.ts";

export type CommentTarget =
  | { kind: "new"; anchor: CommentAnchor }
  /** `undefined` یعنی گفت‌وگو دیگر نیست (همکاری حذفش کرد، یا نشانیِ کهنه). */
  | { kind: "thread"; thread: CommentThread | undefined };

export interface CommentPanelProps {
  boardId: string;
  userId: string;
  target: CommentTarget;
  canComment: boolean;
  isOwner: boolean;
  /** بعد از هر نوشتنِ موفق، تا همکارها باخبر شوند. */
  onWrote: () => void;
  onCreated: (threadId: string) => void;
  onLocate: () => void;
  onClose: () => void;
}

/**
 * پنلِ گفت‌وگو، کنارِ بوم. پس‌زمینه ندارد تا بورد زیرش قابلِ استفاده بماند.
 *
 * ★ دکمه‌ها فقط راحتیِ رابط‌اند؛ اجازه‌ی هر کار را سرور در همان درخواست می‌سنجد.
 */
export function CommentPanel({
  boardId,
  userId,
  target,
  canComment,
  isOwner,
  onWrote,
  onCreated,
  onLocate,
  onClose,
}: CommentPanelProps) {
  const thread = target.kind === "thread" ? target.thread : undefined;
  const actions = useCommentActions(boardId, onWrote);
  const act = useMutation({ mutationFn: (work: () => Promise<unknown>) => work() });
  const mentionable = useMentionable(boardId, canComment);
  const people = (mentionable.data ?? []).filter(({ id }) => id !== userId);
  // کسی که همین حالا با لینک آمده در فهرستِ قبلی نیست.
  const refreshPeople = (): void => void mentionable.refetch();
  const panelRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const messageCount = thread?.comments.length ?? 0;

  useEscape(onClose);
  useReadMentions(
    thread?.id,
    thread?.comments.filter(({ mentions }) => mentions.some(({ id }) => id === userId)).length ?? 0,
  );
  useEffect(() => {
    // جعبه‌ی «کامنتِ تازه» خودش فوکوس می‌گیرد.
    if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.focus();
  }, []);
  // تازه‌ترین پیام پایینِ فهرست است.
  useEffect(() => {
    listRef.current?.scrollTo?.({ top: listRef.current.scrollHeight });
  }, [messageCount]);

  const remove = (comment: Comment): void => {
    const isLast = messageCount === 1;
    const question = isLast
      ? "این تنها پیام است و با حذفش کلِ گفت‌وگو پاک می‌شود. حذف شود؟"
      : "این پیام برای همیشه پاک می‌شود. حذف شود؟";
    if (!window.confirm(question)) return;
    act.mutate(() => actions.remove(comment.id), { onSuccess: isLast ? onClose : undefined });
  };

  return (
    <section
      ref={panelRef}
      className="comment-panel"
      role="dialog"
      aria-label={target.kind === "new" ? "کامنتِ تازه" : "گفت‌وگو"}
      tabIndex={-1}
    >
      <header className="comment-panel__head">
        <h2>{target.kind === "new" ? "کامنتِ تازه" : "گفت‌وگو"}</h2>
        {thread !== undefined && canComment && (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            disabled={act.isPending}
            onClick={() =>
              act.mutate(() => actions.setResolved(thread.id, thread.resolvedAt === null))
            }
          >
            {thread.resolvedAt === null ? "حل شد" : "بازکردنِ دوباره"}
          </button>
        )}
        {(target.kind === "new" || thread !== undefined) && (
          <button
            type="button"
            className="comment-panel__icon"
            aria-label="نمایش روی بوم"
            title="نمایش روی بوم"
            onClick={onLocate}
          >
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="6" />
              <path d="M12 3v4M12 17v4M3 12h4M17 12h4" />
            </svg>
          </button>
        )}
        <button
          type="button"
          className="comment-panel__icon"
          aria-label="بستن"
          title="بستن"
          onClick={onClose}
        >
          ×
        </button>
      </header>

      {target.kind === "thread" && thread === undefined && (
        <p className="field-hint">این گفت‌وگو دیگر نیست.</p>
      )}
      {thread !== undefined && thread.resolvedAt !== null && (
        <p className="comment-panel__resolved">
          {`${thread.resolvedBy?.displayName ?? "همکاری"} این گفت‌وگو را حل‌شده علامت زد.`}
        </p>
      )}
      {act.isError && (
        <p className="field-error" role="alert">
          {errorMessage(act.error)}
        </p>
      )}

      {thread !== undefined && (
        <ol className="comment-list" ref={listRef}>
          {thread.comments.map((comment) => (
            <Message
              key={comment.id}
              comment={comment}
              people={people}
              onMentionStart={refreshPeople}
              canEdit={canComment && comment.author.id === userId}
              canDelete={canComment && (isOwner || comment.author.id === userId)}
              busy={act.isPending}
              onEdit={(body) => actions.edit(comment.id, body)}
              onDelete={() => remove(comment)}
            />
          ))}
        </ol>
      )}

      {thread !== undefined && canComment && thread.resolvedAt === null && (
        <CommentComposer
          key={thread.id}
          label="پاسخ"
          submitLabel="فرستادن"
          people={people}
          onMentionStart={refreshPeople}
          onSubmit={(body) => actions.reply(thread.id, body)}
        />
      )}
      {target.kind === "new" && (
        <CommentComposer
          label="کامنتِ تازه"
          submitLabel="فرستادن"
          people={people}
          autoFocus
          onMentionStart={refreshPeople}
          onSubmit={async (body) => {
            const created = await actions.create({ anchor: target.anchor, body });
            onCreated(created.id);
          }}
        />
      )}
    </section>
  );
}

function Message({
  comment,
  people,
  onMentionStart,
  canEdit,
  canDelete,
  busy,
  onEdit,
  onDelete,
}: {
  comment: Comment;
  people: readonly Person[];
  onMentionStart: () => void;
  canEdit: boolean;
  canDelete: boolean;
  busy: boolean;
  onEdit: (body: string) => Promise<unknown>;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <li className="comment">
      <p className="comment__meta">
        <strong>{comment.author.displayName}</strong>
        <time dateTime={comment.createdAt}>
          {formatJalaliDateTime(new Date(comment.createdAt))}
        </time>
        {comment.editedAt !== null && <span>ویرایش‌شده</span>}
      </p>
      {editing ? (
        <CommentComposer
          label="ویرایشِ پیام"
          submitLabel="ذخیره"
          // نام‌های خودِ پیام اول: کسی که دیگر دسترسی ندارد هم باید با نام دیده شود و با شناسه برگردد.
          people={[...comment.mentions, ...people]}
          initialBody={comment.body}
          autoFocus
          onMentionStart={onMentionStart}
          onSubmit={async (body) => {
            await onEdit(body);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <p className="comment__body" dir="auto">
            {bodyParts(comment.body, comment.mentions).map(({ text, mentioned }, index) =>
              mentioned ? (
                <bdi key={index} className="comment__mention">
                  {text}
                </bdi>
              ) : (
                text
              ),
            )}
          </p>
          {(canEdit || canDelete) && (
            <p className="comment__actions">
              {canEdit && (
                <button type="button" className="link-btn" onClick={() => setEditing(true)}>
                  ویرایش
                </button>
              )}
              {canDelete && (
                <button type="button" className="link-btn" disabled={busy} onClick={onDelete}>
                  حذف
                </button>
              )}
            </p>
          )}
        </>
      )}
    </li>
  );
}
