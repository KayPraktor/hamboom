import type { ExportFormat, ExportScope } from "@hamboom/canvas-core/export";
import { formatNumber } from "@hamboom/i18n";
import { useState } from "react";

import type { ExportRequest } from "./board-export.ts";
import { useEscape } from "./use-escape.ts";

export interface ExportPanelProps {
  isEmpty: boolean;
  selectedIds: readonly string[];
  /** `name: null` یعنی کاربر نامی رویش نگذاشته. */
  frames: readonly { id: string; name: string | null }[];
  /** فایل را می‌سازد و دانلود می‌کند؛ مقدارش هشداری است که باید دیده شود. */
  onExport: (request: ExportRequest) => Promise<string | null>;
  onClose: () => void;
}

const FORMATS: readonly { value: ExportFormat; label: string }[] = [
  { value: "png", label: "PNG" },
  { value: "svg", label: "SVG" },
  { value: "pdf", label: "PDF" },
];
const SCALES = [1, 2, 3];
const BOARD = "board";
const SELECTION = "selection";

type Status = { kind: "idle" | "busy" } | { kind: "warning" | "error"; text: string };

/** پنلِ خروجی — جای منوی ⋯ باز می‌شود و برای هر نقشی هست، چون چیزی را عوض نمی‌کند. */
export function ExportPanel({ isEmpty, selectedIds, frames, onExport, onClose }: ExportPanelProps) {
  const [format, setFormat] = useState<ExportFormat>("png");
  const [scopeKey, setScopeKey] = useState(BOARD);
  const [scale, setScale] = useState(2);
  const [transparent, setTransparent] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const busy = status.kind === "busy";
  // وسطِ کار بسته نمی‌شود، وگرنه هشدارِ آخرِ کار جایی برای دیده‌شدن ندارد.
  const close = () => {
    if (!busy) onClose();
  };
  useEscape(close);

  const submit = async () => {
    const scope: ExportScope =
      scopeKey === BOARD
        ? { kind: "board" }
        : scopeKey === SELECTION
          ? { kind: "selection", ids: selectedIds }
          : { kind: "frame", id: scopeKey };
    setStatus({ kind: "busy" });
    try {
      const warning = await onExport({
        format,
        scope,
        scale,
        transparent: transparent && format !== "pdf",
      });
      if (warning === null) onClose();
      else setStatus({ kind: "warning", text: warning });
    } catch (error) {
      console.error("خروجیِ بورد ساخته نشد", error);
      setStatus({
        kind: "error",
        text: "خروجی ساخته نشد. دوباره بزنید، یا SVG یا فقط یک فریم را امتحان کنید.",
      });
    }
  };

  return (
    <>
      <button type="button" className="menu-backdrop" aria-label="بستنِ پنل" onClick={close} />
      <div className="card-menu board-menu export-panel" role="dialog" aria-label="خروجیِ بورد">
        <fieldset className="export-panel__group">
          <legend>قالب</legend>
          {FORMATS.map(({ value, label }) => (
            <label key={value} className="export-panel__choice">
              <input
                type="radio"
                name="export-format"
                checked={format === value}
                onChange={() => setFormat(value)}
              />
              {label}
            </label>
          ))}
        </fieldset>

        <label className="export-panel__field">
          محدوده
          <select
            className="input input--sm select"
            value={scopeKey}
            onChange={(event) => setScopeKey(event.target.value)}
          >
            <option value={BOARD}>کلِ بورد</option>
            {selectedIds.length > 0 && (
              <option
                value={SELECTION}
              >{`انتخاب‌شده‌ها (${formatNumber(selectedIds.length)})`}</option>
            )}
            {frames.map((frame) => (
              <option key={frame.id} value={frame.id}>
                {frame.name === null ? "فریم" : `فریم: ${frame.name}`}
              </option>
            ))}
          </select>
        </label>

        {format !== "svg" && (
          <fieldset className="export-panel__group">
            <legend>وضوح</legend>
            {SCALES.map((value) => (
              <label key={value} className="export-panel__choice">
                <input
                  type="radio"
                  name="export-scale"
                  checked={scale === value}
                  onChange={() => setScale(value)}
                />
                {`${formatNumber(value)}×`}
              </label>
            ))}
          </fieldset>
        )}

        {format !== "pdf" && (
          <label className="export-panel__check">
            <input
              type="checkbox"
              checked={transparent}
              onChange={(event) => setTransparent(event.target.checked)}
            />
            پس‌زمینه‌ی شفاف
          </label>
        )}

        {isEmpty && <p className="field-hint">بورد خالی است.</p>}
        {status.kind === "warning" && (
          <p className="field-hint" role="status">
            {status.text}
          </p>
        )}
        {status.kind === "error" && (
          <p className="field-error" role="alert">
            {status.text}
          </p>
        )}

        <button
          type="button"
          className="btn btn--primary btn--sm"
          autoFocus
          disabled={busy || isEmpty}
          onClick={() => void submit()}
        >
          {busy ? "در حال ساخت…" : "دانلود"}
        </button>
      </div>
    </>
  );
}
