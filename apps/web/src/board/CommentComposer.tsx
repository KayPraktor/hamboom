import { commentTextBody } from "@hamboom/shared-types";
import { useMutation } from "@tanstack/react-query";
import { type KeyboardEvent, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { errorMessage } from "../api/error-message.ts";
import {
  insertMention,
  labelPeople,
  mentionQuery,
  type Person,
  suggestPeople,
  toBody,
  toDraft,
} from "./comment-text.ts";

export interface CommentComposerProps {
  /** نامِ جعبه برای صفحه‌خوان، و متنِ راهنمای داخلش. */
  label: string;
  submitLabel: string;
  /** کسانی که با @ پیشنهاد می‌شوند. */
  people: readonly Person[];
  /** متنِ ذخیره‌شده‌ی پیامی که ویرایش می‌شود. */
  initialBody?: string;
  autoFocus?: boolean;
  /** کاربر یک @ِ تازه زد؛ جای تازه‌کردنِ `people`. */
  onMentionStart?: () => void;
  onSubmit: (body: string) => Promise<unknown>;
  onCancel?: () => void;
}

/** جعبه‌ی نوشتنِ کامنت با پیشنهادِ @منشن. متن تا وقتی سرور نپذیرفته پاک نمی‌شود. */
export function CommentComposer({
  label,
  submitLabel,
  people,
  initialBody = "",
  autoFocus = false,
  onMentionStart,
  onSubmit,
  onCancel,
}: CommentComposerProps) {
  // نام‌ها در طولِ نوشتن ثابت می‌مانند: تازه‌واردی هم‌نام اگر اولِ فهرست بیاید، «@علی»ِ نوشته‌شده نباید مالِ او شود.
  const [known, setKnown] = useState(people);
  const added = people.filter(({ id }) => !known.some((person) => person.id === id));
  if (added.length > 0) setKnown([...known, ...added]);
  const labeled = useMemo(() => labelPeople(known), [known]);
  const [text, setText] = useState(() => toDraft(initialBody, labeled));
  const [caret, setCaret] = useState(0);
  const [highlighted, setHighlighted] = useState(0);
  /** جای `@`یی که کاربر پیشنهادش را با Esc بست. */
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const nextCaret = useRef<number | null>(null);
  const listId = useId();

  const send = useMutation({ mutationFn: onSubmit, onSuccess: () => setText("") });
  const parsed = commentTextBody.safeParse({ body: toBody(text, labeled) });
  const tooLong = !parsed.success && text.trim().length > 0;

  const query = mentionQuery(text, caret);
  const suggestions =
    query === null || query.start === dismissedAt
      ? []
      : suggestPeople(
          labeled.filter(({ id }) => people.some((person) => person.id === id)),
          query.query,
        );
  const active = Math.min(highlighted, suggestions.length - 1);

  // مکان‌نما بعد از نشستنِ متنِ تازه جابه‌جا می‌شود، وگرنه مرورگر آن را به آخرِ متن می‌بَرد.
  useLayoutEffect(() => {
    if (nextCaret.current === null) return;
    boxRef.current?.setSelectionRange(nextCaret.current, nextCaret.current);
    nextCaret.current = null;
  }, [text]);

  const pick = (index: number): void => {
    const person = suggestions[index];
    if (query === null || person === undefined) return;
    const next = insertMention(text, query, person);
    nextCaret.current = next.caret;
    setText(next.text);
    setCaret(next.caret);
    setHighlighted(0);
  };

  const submit = (): void => {
    if (parsed.success && !send.isPending) send.mutate(parsed.data.body);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    // کلیدهای صفحه‌کلیدِ در حالِ ترکیبِ نویسه (IME) مالِ خودش است.
    if (event.nativeEvent.isComposing) return;
    if (suggestions.length > 0) {
      const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      if (step !== 0) {
        event.preventDefault();
        setHighlighted((active + step + suggestions.length) % suggestions.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        pick(active);
        return;
      }
    }
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      submit();
      return;
    }
    if (event.key !== "Escape") return;
    // پله‌پله: فهرستِ پیشنهاد، بعد خودِ جعبه، و Esc ِ بعدی پنل را می‌بندد. وگرنه یک Esc متنِ نوشته‌شده را دور می‌ریخت.
    if (suggestions.length > 0) {
      event.stopPropagation();
      setDismissedAt(query?.start ?? null);
    } else if (onCancel !== undefined) {
      event.stopPropagation();
      onCancel();
    } else if (text.length > 0) {
      event.stopPropagation();
      event.currentTarget.blur();
    }
  };

  return (
    <form
      className="comment-composer"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="comment-composer__box">
        <textarea
          ref={boxRef}
          className="input comment-composer__input"
          dir="auto"
          rows={3}
          value={text}
          autoFocus={autoFocus}
          aria-label={label}
          aria-autocomplete="list"
          aria-controls={suggestions.length > 0 ? listId : undefined}
          aria-activedescendant={suggestions.length > 0 ? `${listId}-${active}` : undefined}
          placeholder={`${label}… (با @ همکارت را صدا بزن)`}
          onChange={(event) => {
            const { value, selectionStart } = event.target;
            const next = mentionQuery(value, selectionStart);
            if (next !== null && next.start !== query?.start) onMentionStart?.();
            setText(value);
            setCaret(selectionStart);
            setHighlighted(0);
            setDismissedAt((at) => (value[at ?? -1] === "@" ? at : null));
          }}
          onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
          onKeyDown={onKeyDown}
        />
        {suggestions.length > 0 && (
          <ul id={listId} className="comment-suggestions" role="listbox" aria-label="همکاران">
            {suggestions.map((person, index) => (
              <li
                key={person.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                className={`comment-suggestions__item${index === active ? " is-active" : ""}`}
                // فوکوس در جعبه بمانَد.
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => pick(index)}
              >
                {person.label}
              </li>
            ))}
          </ul>
        )}
      </div>
      {tooLong && <p className="field-hint">پیام بیش از ۴۰۰۰ نویسه است.</p>}
      {send.isError && (
        <p className="field-error" role="alert">
          {errorMessage(send.error)}
        </p>
      )}
      <div className="comment-composer__actions">
        <button
          type="submit"
          className="btn btn--primary btn--sm"
          disabled={!parsed.success || send.isPending}
          title="Ctrl+Enter"
        >
          {submitLabel}
        </button>
        {onCancel !== undefined && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={onCancel}>
            انصراف
          </button>
        )}
      </div>
    </form>
  );
}
