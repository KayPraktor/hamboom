import { formatNumber } from "@hamboom/i18n";
import { Link } from "@tanstack/react-router";

import { useMyMentions } from "./mentions-queries.ts";

/** راهِ رسیدن به «منشن‌های من» با شمارِ خوانده‌نشده‌ها — در هدر، و روی بورد (که هدر را می‌پوشاند) فقط وقتی چیزی هست. */
export function MentionsLink({ hideWhenZero = false }: { hideWhenZero?: boolean }) {
  const unread = useMyMentions().data?.unread ?? 0;
  if (hideWhenZero && unread === 0) return null;
  return (
    <Link
      to="/inbox"
      className="mentions-link"
      aria-label={unread === 0 ? "منشن‌های من" : `منشن‌های من، ${formatNumber(unread)} خوانده‌نشده`}
      title="منشن‌های من"
    >
      <span aria-hidden="true">@</span>
      {unread > 0 && <span className="mentions-link__count">{formatNumber(unread)}</span>}
    </Link>
  );
}
