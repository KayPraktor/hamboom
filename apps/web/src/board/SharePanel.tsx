import type { AssignableBoardRole, BoardAccessMode } from "@hamboom/shared-types";
import { useState } from "react";

import { errorMessage } from "../api/error-message.ts";
import { LinkField } from "../LinkField.tsx";
import { useMembers } from "../team/team-queries.ts";
import {
  ACCESS_MODES,
  BOARD_ROLE_FA,
  isLinkMode,
  SHARE_ROLES,
  sharedLinkUrl,
  useBoardAccess,
  useSharingActions,
} from "./board-sharing.ts";
import { useEscape } from "./use-escape.ts";

export interface SharePanelProps {
  boardId: string;
  teamId: string;
  userId: string;
  onClose: () => void;
}

/**
 * اشتراک‌گذاریِ بورد، فقط برای مالک — زیرِ دکمه‌ی خودش باز می‌شود ([`ShareButton`](./ShareButton.tsx)).
 *
 * ★ حالتِ دسترسی با دکمه ذخیره می‌شود نه با خودِ انتخاب: جابه‌جایی با کلیدهای جهت از همه‌ی گزینه‌های سرِ راه رد می‌شود و بورد را یک لحظه به
 * روی همه باز می‌کرد. پیامدِ هر تغییر هم پیش از ذخیره همان‌جا نوشته می‌شود.
 */
export function SharePanel({ boardId, teamId, userId, onClose }: SharePanelProps) {
  const access = useBoardAccess(boardId);
  const teammates = useMembers(teamId);
  const { setAccess, addMember, setRole, removeMember } = useSharingActions(boardId);
  const [picked, setPicked] = useState<BoardAccessMode | null>(null);
  /** سرور توکن را فقط هنگامِ ساختن می‌دهد (hash نگه می‌دارد)، پس تا پنل باز است همین‌جا می‌مانَد. */
  const [link, setLink] = useState<string | null>(null);
  const [newcomer, setNewcomer] = useState("");
  const [newcomerRole, setNewcomerRole] = useState<AssignableBoardRole>("viewer");
  useEscape(onClose);

  const busy =
    setAccess.isPending || addMember.isPending || setRole.isPending || removeMember.isPending;
  const failure =
    setAccess.error ??
    addMember.error ??
    setRole.error ??
    removeMember.error ??
    access.error ??
    teammates.error;

  const current = access.data?.accessMode;
  const mode = picked ?? current;
  const members = access.data?.members ?? [];
  const candidates = (teammates.data ?? [])
    .map(({ user }) => user)
    .filter(({ id }) => id !== userId && !members.some(({ user }) => user.id === id));

  const applyMode = (accessMode: BoardAccessMode, regenerate?: true): void => {
    setAccess.mutate(
      { accessMode, regenerate },
      {
        onSuccess: ({ linkActive, linkToken }) => {
          if (linkToken !== undefined) setLink(sharedLinkUrl(linkToken));
          else if (!linkActive) setLink(null);
        },
      },
    );
  };

  return (
    <>
      <button type="button" className="menu-backdrop" aria-label="بستنِ پنل" onClick={onClose} />
      <div
        className="card-menu board-menu export-panel share-panel"
        role="dialog"
        aria-label="اشتراک‌گذاری"
      >
        {failure !== null && (
          <p className="field-error" role="alert">
            {errorMessage(failure)}
          </p>
        )}
        {access.isPending && <p className="field-hint">در حال بارگذاری…</p>}

        {current !== undefined && mode !== undefined && (
          <form
            className="share-panel__section"
            onSubmit={(event) => {
              event.preventDefault();
              applyMode(mode);
            }}
          >
            <fieldset className="export-panel__group share-panel__modes">
              <legend>چه کسی به این بورد می‌رسد؟</legend>
              {ACCESS_MODES.map((option) => (
                <label key={option.mode} className="export-panel__choice">
                  <input
                    type="radio"
                    name="access-mode"
                    checked={mode === option.mode}
                    disabled={busy}
                    onChange={() => setPicked(option.mode)}
                  />
                  {option.label}
                </label>
              ))}
            </fieldset>
            <p className="field-hint">{ACCESS_MODES.find((o) => o.mode === mode)?.hint}</p>
            {current === "team" && mode !== "team" && (
              <p className="share-panel__warning">
                {`هم‌تیمی‌ها دیگر این بورد را نمی‌بینند، مگر ${
                  isLinkMode(mode) ? "لینک را باز کنند یا " : ""
                }پایین با نام اضافه‌شان کنی.`}
              </p>
            )}
            {access.data?.linkActive === true && !isLinkMode(mode) && (
              <p className="share-panel__warning">
                لینکِ فعلی برای همیشه از کار می‌افتد و هر کس با آن آمده دیگر بورد را نمی‌بیند.
              </p>
            )}
            <button
              type="submit"
              className="btn btn--primary btn--sm"
              disabled={busy || mode === current}
            >
              ذخیره‌ی دسترسی
            </button>
          </form>
        )}

        {current !== undefined && isLinkMode(current) && (
          <div className="share-panel__section">
            {link !== null ? (
              <LinkField key={link} link={link} label="لینکِ بورد" />
            ) : (
              <p className="field-hint">
                لینک فعال است، ولی نشانی‌اش فقط هنگامِ ساختن نشان داده می‌شود. اگر گمش کرده‌ای لینکِ
                تازه بساز.
              </p>
            )}
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    "لینکِ قبلی از کار می‌افتد و هر کس با آن آمده باید لینکِ تازه را باز کند. لینکِ تازه ساخته شود؟",
                  )
                ) {
                  applyMode(current, true);
                }
              }}
            >
              ساختِ لینکِ تازه
            </button>
          </div>
        )}

        {current !== undefined && teammates.data !== undefined && (
          <div className="share-panel__section">
            <p className="card-menu__label">کسانی که با نام اضافه شده‌اند</p>
            {members.map(({ user, role }) => (
              <div key={user.id} className="share-panel__person">
                <span className="share-panel__name">{user.displayName}</span>
                <select
                  className="input input--sm select"
                  aria-label={`نقشِ ${user.displayName}`}
                  value={role}
                  disabled={busy}
                  onChange={(event) =>
                    setRole.mutate({
                      userId: user.id,
                      role: event.target.value as AssignableBoardRole,
                    })
                  }
                >
                  {role === "owner" && <option value="owner">{BOARD_ROLE_FA.owner}</option>}
                  <RoleOptions />
                </select>
                <button
                  type="button"
                  className="comment-panel__icon"
                  aria-label={`حذفِ ${user.displayName}`}
                  title="حذف"
                  disabled={busy}
                  onClick={() => removeMember.mutate(user.id)}
                >
                  ×
                </button>
              </div>
            ))}
            {candidates.length > 0 ? (
              <form
                className="share-panel__person"
                onSubmit={(event) => {
                  event.preventDefault();
                  addMember.mutate(
                    { userId: newcomer, role: newcomerRole },
                    { onSuccess: () => setNewcomer("") },
                  );
                }}
              >
                <select
                  className="input input--sm select share-panel__name"
                  aria-label="هم‌تیمی"
                  value={newcomer}
                  disabled={busy}
                  onChange={(event) => setNewcomer(event.target.value)}
                >
                  <option value="">انتخابِ هم‌تیمی…</option>
                  {candidates.map(({ id, displayName }) => (
                    <option key={id} value={id}>
                      {displayName}
                    </option>
                  ))}
                </select>
                <select
                  className="input input--sm select"
                  aria-label="نقشِ تازه‌وارد"
                  value={newcomerRole}
                  disabled={busy}
                  onChange={(event) => setNewcomerRole(event.target.value as AssignableBoardRole)}
                >
                  <RoleOptions />
                </select>
                <button
                  type="submit"
                  className="btn btn--ghost btn--sm"
                  disabled={busy || newcomer === ""}
                >
                  افزودن
                </button>
              </form>
            ) : (
              members.length === 0 && (
                <p className="field-hint">
                  کسِ دیگری در این فضا نیست. برای آوردنِ دیگران لینک بساز، یا از صفحه‌ی تیم دعوتشان
                  کن.
                </p>
              )
            )}
            {current === "team" && (candidates.length > 0 || members.length > 0) && (
              <p className="field-hint">
                عضوِ تیم همین حالا ویرایشگر است؛ نقشِ این‌جا دسترسیِ تیمش را بیشتر می‌کند ولی کمترش
                نمی‌کند.
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );
}

function RoleOptions() {
  return SHARE_ROLES.map((role) => (
    <option key={role} value={role}>
      {BOARD_ROLE_FA[role]}
    </option>
  ));
}
