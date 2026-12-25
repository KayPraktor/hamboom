import { toPersianDigits } from "@hamboom/i18n";
import { persianSearchKey } from "@hamboom/shared-types";

/**
 * متنِ کامنت بینِ سه شکل: آنچه ذخیره می‌شود (`<@شناسه>`)، آنچه در جعبه‌ی نوشتن است (`@نام`) و آنچه روی صفحه می‌آید.
 *
 * ★ شناسه ذخیره می‌شود نه نام، چون نام عوض می‌شود و یکتا هم نیست؛ ولی کاربر هرگز شناسه نمی‌بیند.
 */

export interface Person {
  id: string;
  displayName: string;
}

/** نفری که می‌شود منشنش کرد، با نامی که در **همین فهرست** یکتاست. */
export interface LabeledPerson extends Person {
  label: string;
}

const TOKEN = /<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/gi;
/** نویسه‌ای که اگر به نام چسبیده باشد یعنی آن کلمه نامِ این نفر نیست («@علی» داخلِ «@علیزاده»). */
const WORD = String.raw`\p{L}\p{M}\p{N}_\u200c`;
const MAX_NAME_LENGTH = 80;
const MAX_SUGGESTIONS = 8;

export function bodyParts(
  body: string,
  people: readonly Person[],
): { text: string; mentioned: boolean }[] {
  const names = new Map(people.map(({ id, displayName }) => [id.toLowerCase(), displayName]));
  // `split` با گروه، شناسه‌ها را در خانه‌های فرد می‌گذارد.
  return body
    .split(TOKEN)
    .map((text, i) =>
      i % 2 === 0
        ? { text, mentioned: false }
        : { text: `@${names.get(text.toLowerCase()) ?? "کاربر"}`, mentioned: true },
    )
    .filter(({ text }) => text.length > 0);
}

/** هر نفر یک بار، و دو نفرِ هم‌نام با شماره از هم جدا؛ اولی نامِ ساده را نگه می‌دارد. */
export function labelPeople(people: readonly Person[]): LabeledPerson[] {
  const used = new Set<string>();
  const seen = new Set<string>();
  const labeled: LabeledPerson[] = [];
  for (const { id, displayName } of people) {
    if (seen.has(id)) continue;
    seen.add(id);
    let label = displayName;
    for (let n = 2; used.has(label); n++) label = `${displayName} (${toPersianDigits(String(n))})`;
    used.add(label);
    labeled.push({ id, displayName, label });
  }
  return labeled;
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function toBody(draft: string, people: readonly LabeledPerson[]): string {
  if (people.length === 0) return draft;
  const byLabel = new Map(people.map(({ label, id }) => [label, id]));
  // بلندترین نام اول، وگرنه «@علی» پیش از «@علی (۲)» می‌نشیند.
  const labels = [...byLabel.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp);
  const pattern = new RegExp(`(^|[^${WORD}])@(${labels.join("|")})(?![${WORD}])`, "gu");
  return draft.replace(
    pattern,
    (_, before: string, label: string) => `${before}<@${byLabel.get(label)!}>`,
  );
}

export function toDraft(body: string, people: readonly LabeledPerson[]): string {
  const labels = new Map(people.map(({ id, label }) => [id.toLowerCase(), label]));
  return body.replace(TOKEN, (token, id: string) => {
    const label = labels.get(id.toLowerCase());
    return label === undefined ? token : `@${label}`;
  });
}

export interface MentionQuery {
  /** جای خودِ `@`. */
  start: number;
  query: string;
}

export function mentionQuery(text: string, caret: number): MentionQuery | null {
  const start = text.lastIndexOf("@", caret - 1);
  if (caret === 0 || start === -1) return null;
  if (new RegExp(`[${WORD}]$`, "u").test(text.slice(0, start))) return null;
  const query = text.slice(start + 1, caret);
  return query.includes("\n") || query.length > MAX_NAME_LENGTH ? null : { start, query };
}

export function suggestPeople(people: readonly LabeledPerson[], query: string): LabeledPerson[] {
  // `persianSearchKey` فاصله‌ی آخر را می‌بُرَد، و همان فاصله است که می‌گوید نام تمام شده.
  const wanted = persianSearchKey(query) + (/\s$/.test(query) ? " " : "");
  return people
    .filter(({ label }) => ` ${persianSearchKey(label)}`.includes(` ${wanted}`))
    .slice(0, MAX_SUGGESTIONS);
}

export function insertMention(
  text: string,
  { start, query }: MentionQuery,
  person: LabeledPerson,
): { text: string; caret: number } {
  const before = `${text.slice(0, start)}@${person.label} `;
  return { text: before + text.slice(start + 1 + query.length), caret: before.length };
}
