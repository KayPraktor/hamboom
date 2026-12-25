import { HamboomCanvas, type HamboomCanvasProps } from "@hamboom/canvas-core";
import type { ElementChangeSet } from "@hamboom/canvas-core/sync";
import { createCanvasBinding } from "@hamboom/canvas-sync";
import { formatJalaliDateTime } from "@hamboom/i18n";
import type { BoardVersion } from "@hamboom/shared-types";
import type { BoardDocument } from "@hamboom/ydoc-schema";
import { useEffect, useRef, useState } from "react";

import { errorMessage } from "../api/error-message.ts";
import { resolveAsset } from "./asset-transport.ts";
import {
  NOT_SAVED_YET,
  useCreateBoardVersion,
  useVersionDocument,
  versionTitle,
} from "./board-versions.ts";

type CanvasApi = Parameters<NonNullable<HamboomCanvasProps["onReady"]>>[0];

export interface VersionPreviewProps {
  boardId: string;
  version: BoardVersion;
  /** وصل، ذخیره‌شده و هنوز ویرایشگر. */
  ready: boolean;
  /** تغییری که بوردِ زنده را به این سند می‌رسانَد؛ `null` یعنی همین حالا یکی‌اند. */
  changesTo: (document: BoardDocument) => ElementChangeSet | null;
  onRestore: (changes: ElementChangeSet) => void;
  onClose: () => void;
}

/** یک نسخه روی بومِ فقط‌خواندنیِ جدا؛ تا دکمه‌ی بازگردانی زده نشود بوردِ زنده دست نمی‌خورد. */
export function VersionPreview({
  boardId,
  version,
  ready,
  changesTo,
  onRestore,
  onClose,
}: VersionPreviewProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const content = useVersionDocument(boardId, version.id);
  const keepCurrent = useCreateBoardVersion(boardId);
  const [unchanged, setUnchanged] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog !== null && !dialog.open) dialog.showModal();
  }, []);

  const restore = async (document: BoardDocument) => {
    if (changesTo(document) === null) {
      setUnchanged(true);
      return;
    }
    try {
      await keepCurrent.mutateAsync({ kind: "pre_restore" });
    } catch {
      return; // پیامش از `keepCurrent.error` می‌آید
    }
    // بستنِ پنجره وسطِ کار یعنی انصراف.
    if (ref.current === null) return;
    // دوباره حساب می‌شود: همکار ممکن است در همین فاصله چیزی کشیده باشد.
    const changes = changesTo(document);
    if (changes === null) {
      setUnchanged(true);
      return;
    }
    // اول بسته می‌شود: زیرِ پنجره‌ی modal بورد inert است و فوکوس نمی‌گیرد.
    ref.current.close();
    onRestore(changes);
  };

  const failure = keepCurrent.error ?? content.error;

  return (
    <dialog
      ref={ref}
      className="version-preview"
      aria-labelledby="version-preview-title"
      onClose={onClose}
    >
      <div className="version-preview__inner">
        <header className="version-preview__head">
          <div>
            <h2 id="version-preview-title">{versionTitle(version)}</h2>
            <p className="field-hint">
              {formatJalaliDateTime(new Date(version.createdAt))}
              {" · فقط برای تماشا"}
            </p>
          </div>
          <div className="version-preview__actions">
            <button
              type="button"
              className="btn btn--primary btn--sm"
              disabled={!ready || content.data === undefined || keepCurrent.isPending}
              onClick={() => content.data !== undefined && void restore(content.data)}
            >
              {keepCurrent.isPending ? "در حال بازگرداندن…" : "بازگرداندنِ این نسخه"}
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => ref.current?.close()}
            >
              بستن
            </button>
          </div>
        </header>

        {failure !== null ? (
          <p className="field-error" role="alert">
            {errorMessage(failure)}
          </p>
        ) : (
          <p className="field-hint" role="status">
            {!ready
              ? NOT_SAVED_YET
              : unchanged
                ? "بورد همین حالا همین شکل است."
                : "بازگرداندن برای همه‌ی همکاران اعمال می‌شود. پیش از آن، وضعِ فعلیِ بورد هم یک نسخه می‌شود."}
          </p>
        )}

        <div className="version-preview__canvas">
          {content.isPending && <p className="field-hint">در حال گرفتنِ نسخه…</p>}
          {content.data !== undefined && <VersionCanvas document={content.data} />}
        </div>
      </div>
    </dialog>
  );
}

function VersionCanvas({ document }: { document: BoardDocument }) {
  const [canvas, setCanvas] = useState<CanvasApi | null>(null);
  useEffect(() => {
    if (canvas === null) return;
    // موتور api را پیش از نوشتنِ صحنه‌ی اولیه‌ی خالیِ خودش می‌دهد و آن صحنه هر چه را زودتر نوشته شده پاک می‌کند. اولین `onChange` بعد از
    // آن است. بوردِ زنده این را لازم ندارد، چون محتوایش همیشه دیرتر از IndexedDB یا سرور می‌رسد.
    const stop = canvas.onChange(() => {
      stop();
      createCanvasBinding({ api: canvas, assets: { resolve: resolveAsset } }).replaceDocument(
        document,
      );
      canvas.scrollToContent(canvas.getSceneElements(), { fitToContent: true });
    });
    return stop;
  }, [canvas, document]);
  return <HamboomCanvas onReady={setCanvas} viewModeEnabled hideNativeUI />;
}
