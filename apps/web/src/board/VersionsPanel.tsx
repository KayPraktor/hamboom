import { formatJalaliDateTime, formatJalaliShort } from "@hamboom/i18n";
import type { BoardVersion } from "@hamboom/shared-types";
import { useState } from "react";

import { errorMessage } from "../api/error-message.ts";
import {
  NOT_SAVED_YET,
  useBoardVersions,
  useCreateBoardVersion,
  versionTitle,
} from "./board-versions.ts";
import { useEscape } from "./use-escape.ts";

export interface VersionsPanelProps {
  boardId: string;
  /** وصل و ذخیره‌شده؛ نسخه را سرور از آنچه ذخیره شده می‌سازد. */
  ready: boolean;
  onOpen: (version: BoardVersion) => void;
  onClose: () => void;
}

/** تاریخچه‌ی بورد، فقط برای ویرایشگر — جای منوی ⋯ باز می‌شود، مثلِ `ExportPanel`. */
export function VersionsPanel({ boardId, ready, onOpen, onClose }: VersionsPanelProps) {
  const [label, setLabel] = useState("");
  const versions = useBoardVersions(boardId);
  const create = useCreateBoardVersion(boardId);
  const name = label.trim();
  const failure = create.error ?? versions.error;
  useEscape(onClose);

  return (
    <>
      <button type="button" className="menu-backdrop" aria-label="بستنِ پنل" onClick={onClose} />
      <div
        className="card-menu board-menu export-panel versions-panel"
        role="dialog"
        aria-label="تاریخچه‌ی بورد"
      >
        <form
          className="versions-panel__form"
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate({ kind: "manual", label: name }, { onSuccess: () => setLabel("") });
          }}
        >
          <input
            className="input input--sm"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            aria-label="نامِ نسخه"
            placeholder="نامی برای وضعِ فعلی"
            maxLength={120}
            autoFocus
          />
          <button
            type="submit"
            className="btn btn--primary btn--sm"
            disabled={!ready || name.length === 0 || create.isPending}
          >
            ثبتِ نسخه
          </button>
        </form>
        {!ready && <p className="field-hint">{NOT_SAVED_YET}</p>}
        {failure !== null && (
          <p className="field-error" role="alert">
            {errorMessage(failure)}
          </p>
        )}

        {versions.isPending && <p className="field-hint">در حال گرفتنِ نسخه‌ها…</p>}
        {versions.data?.length === 0 && (
          <p className="field-hint">
            هنوز نسخه‌ای نیست. بوردی که تغییر کرده باشد هر شب خودکار یک نسخه می‌گیرد.
          </p>
        )}
        {versions.data !== undefined && versions.data.length > 0 && (
          <ul className="versions-list">
            {versions.data.map((version) => (
              <li key={version.id}>
                <button
                  type="button"
                  className="card-menu__item versions-list__item"
                  onClick={() => onOpen(version)}
                >
                  <span className="versions-list__title">{versionTitle(version)}</span>
                  <span className="versions-list__meta">
                    {formatJalaliDateTime(new Date(version.createdAt))}
                    {version.createdBy !== null && ` · ${version.createdBy.displayName}`}
                  </span>
                  {version.expiresAt !== null && (
                    <span className="versions-list__meta">
                      {`تا ${formatJalaliShort(new Date(version.expiresAt))} می‌ماند`}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
