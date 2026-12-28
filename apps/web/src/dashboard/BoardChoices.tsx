import type { ReactNode } from "react";

import { templateThumbnail } from "./template-thumbnails.ts";
import type { NewBoard } from "./use-new-board.ts";

/** بوردِ خالی و بعد قالب‌ها، با ترتیبِ سرور. `described` زیرِ هر کدام یک خط توضیح می‌گذارد. */
export function BoardChoices({
  newBoard: { templates, create, start },
  className,
  described = false,
}: {
  newBoard: NewBoard;
  className: string;
  described?: boolean;
}) {
  return (
    <ul className={className}>
      <Choice
        title="بوردِ خالی"
        description={described && "از صفر شروع کنید."}
        disabled={create.isPending}
        onChoose={() => start()}
      >
        <span className="template-card__blank">+</span>
      </Choice>
      {templates.data?.map((t) => (
        <Choice
          key={t.id}
          title={t.title}
          description={described && t.description}
          disabled={create.isPending}
          onChoose={() => start(t.id)}
        >
          <Thumbnail slug={t.slug} />
        </Choice>
      ))}
    </ul>
  );
}

/** بورد بعداً بینِ فضاها جابه‌جا نمی‌شود، پس کسی که بیش از یک فضا دارد باید پیش از ساختن انتخاب کند. */
export function TeamSelect({ newBoard: { teams, teamId, setTeamId } }: { newBoard: NewBoard }) {
  if (teams.length < 2) return null;
  return (
    <label className="new-board__team">
      <span className="new-board__team-label">فضای بورد</span>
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
  description: string | false;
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
        {description && <span className="template-card__text">{description}</span>}
      </button>
    </li>
  );
}

function Thumbnail({ slug }: { slug: string }) {
  const src = templateThumbnail(slug);
  return src === undefined ? null : <img src={src} alt="" loading="lazy" decoding="async" />;
}
