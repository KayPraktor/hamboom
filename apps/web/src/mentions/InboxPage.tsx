import { formatJalaliDateTime } from "@hamboom/i18n";
import type { Mention } from "@hamboom/shared-types";
import { Link } from "@tanstack/react-router";

import { errorMessage } from "../api/error-message.ts";
import { bodyParts } from "../board/comment-text.ts";
import { useMarkMentionsRead, useMyMentions } from "./mentions-queries.ts";

/** «منشن‌های من» — هر ردیف به همان گفت‌وگو روی بوردش می‌رسد، و بازشدنش آن را خوانده‌شده می‌کند. */
export function InboxPage() {
  const mentions = useMyMentions();
  const markRead = useMarkMentionsRead();
  const failure = markRead.error ?? mentions.error;

  return (
    <div className="inbox">
      <div className="dashboard__bar">
        <h1>منشن‌های من</h1>
        {mentions.data !== undefined && mentions.data.unread > 0 && (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            disabled={markRead.isPending}
            onClick={() => markRead.mutate({})}
          >
            همه را خوانده‌شده کن
          </button>
        )}
      </div>
      {failure !== null && (
        <p className="field-error" role="alert">
          {errorMessage(failure)}
        </p>
      )}
      {mentions.isPending && <div className="loader">در حال بارگذاری…</div>}
      {mentions.data?.items.length === 0 && (
        <p className="empty-state">
          هنوز کسی صدایت نزده. وقتی همکاری در کامنتِ یک بورد با @ نامت را بنویسد، این‌جا می‌بینی.
        </p>
      )}
      {mentions.data !== undefined && mentions.data.items.length > 0 && (
        <ul className="member-list">
          {mentions.data.items.map((mention) => (
            <MentionRow key={mention.commentId} mention={mention} />
          ))}
        </ul>
      )}
    </div>
  );
}

function MentionRow({ mention }: { mention: Mention }) {
  const { author, body, boardId, boardTitle, createdAt, mentions, readAt, threadId } = mention;
  return (
    <li>
      <Link
        to="/b/$boardId"
        params={{ boardId }}
        search={{ thread: threadId }}
        className={`mention-row${readAt === null ? " is-unread" : ""}`}
      >
        <span className="comment__meta">
          <strong>{author.displayName}</strong>
          <span>{boardTitle}</span>
          <time dateTime={createdAt}>{formatJalaliDateTime(new Date(createdAt))}</time>
          {readAt === null && <span className="mention-row__unread">خوانده‌نشده</span>}
        </span>
        <span className="mention-row__body" dir="auto">
          {bodyParts(body, mentions)
            .map(({ text }) => text)
            .join("")}
        </span>
      </Link>
    </li>
  );
}
