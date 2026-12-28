import { t } from "@hamboom/i18n";
import type { ReactNode } from "react";

import { toolIcon } from "./toolbar-icons";
import { HB_TOOLS, type ToolId } from "./toolbar-tools";
import { VerticalToolbar, type ToolbarHistory } from "./VerticalToolbar";
import "./overlay-layout.css";
import "./toolbar.css";

/**
 * نوار ابزارِ هم‌بوم — گام ۴٫۲.
 *
 * دو چیدمان دارد (`orientation`، پیش‌فرض `"horizontal"`):
 *
 * - **افقی** (پیش‌فرض، سازگار با گذشته): **پایین، وسط، شناور** — جهت‌خنثی، پس
 *   دعوای چپ/راستِ RTL را ندارد. هر دوازده ابزار یک دکمه دارند. مرکز با `margin-inline: auto` (نه `left`) تا با
 *   گیتِ Stylelintِ ADR-016 نسازد.
 * - **عمودی** (نوارِ خودِ محصول): [`VerticalToolbar`](./VerticalToolbar.tsx)، هشت دکمه‌ی گروه‌بندی‌شده روی لبه‌ی **inline-start**.
 *
 * ── ارائه‌ای است، نه رفتاری ────────────────────────────────────────────
 *
 * این کامپوننت فقط دکمه‌ها را می‌کشد و `onSelectTool` را صدا می‌زند؛ سیم‌کشیِ
 * واقعیِ ابزار (setActiveTool موتور، ابزارهای استیکی/قلم، انتخابگرِ فایلِ تصویر)
 * و میانبرها با مصرف‌کننده است (`toolForShortcut` برای نگاشتِ کلید). این تفکیک
 * تست را ساده و رفتار را قابلِ ترکیب نگه می‌دارد.
 */

export interface ToolbarProps {
  activeTool: ToolId;
  onSelectTool: (id: ToolId) => void;
  /**
   * چیدمان — افقیِ پایین-وسط (پیش‌فرض) یا عمودیِ لبه‌ی inline-start.
   * افزایشی و سازگار با گذشته: مصرف‌کننده‌های موجود بدونِ تغییر افقی می‌مانند.
   */
  orientation?: "horizontal" | "vertical";
  /** انتخابگرِ ابزارِ روشن (رنگِ استیکی، نوعِ شکل، …) که کنارِ دکمه‌ی خودش می‌نشیند. فقط در عمودی. */
  flyout?: ReactNode;
  /** بدونش واگرد و ازنو نشان داده نمی‌شوند. فقط در عمودی. */
  history?: ToolbarHistory;
}

export function Toolbar({ orientation = "horizontal", flyout, history, ...tools }: ToolbarProps) {
  if (orientation === "vertical") {
    return <VerticalToolbar {...tools} flyout={flyout} history={history} />;
  }
  return (
    <div
      className="hb-toolbar hb-overlay hb-overlay--bottom-center"
      role="toolbar"
      aria-label="ابزارها"
      aria-orientation="horizontal"
    >
      {HB_TOOLS.map((tool) => {
        const label = t(tool.labelKey);
        const active = tools.activeTool === tool.id;
        const shortcut = tool.shortcut.toUpperCase();
        return (
          <button
            key={tool.id}
            type="button"
            className={`hb-tool${active ? " is-active" : ""}`}
            title={`${label} · ${shortcut}`}
            aria-label={label}
            aria-pressed={active}
            aria-keyshortcuts={shortcut}
            onClick={() => tools.onSelectTool(tool.id)}
          >
            {toolIcon(tool.id)}
          </button>
        );
      })}
    </div>
  );
}
