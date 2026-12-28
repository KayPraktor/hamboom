import { t } from "@hamboom/i18n";

import type { EngineAction } from "./engine-keys.ts";

export type BoardMenuAction = EngineAction | "copy" | "paste" | "fit";

export interface BoardMenuState {
  on: "element" | "canvas";
  /** بیننده و کامنت‌گذار. */
  readOnly: boolean;
  locked: boolean;
  canGroup: boolean;
  canUngroup: boolean;
}

export interface BoardMenuItem {
  id: BoardMenuAction;
  label: string;
  /** فقط کلیدی که با صفحه‌کلیدِ فارسی هم کار می‌کند؛ موتور بقیه را از حرفِ لاتین می‌شناسد. */
  keys?: string;
  /** پیش از این گزینه خطِ جداکننده می‌آید. */
  apart?: true;
}

const COPY: BoardMenuItem = { id: "copy", label: t("action.copy"), keys: "Ctrl+C" };
const PASTE: BoardMenuItem = { id: "paste", label: t("action.paste"), keys: "Ctrl+V" };

/** گزینه‌های راست‌کلیک و دکمه‌ی «بیشتر»ِ نوارِ انتخاب؛ فقط آنچه همین حالا کاری می‌کند. */
export function boardMenuItems(state: BoardMenuState): BoardMenuItem[] {
  const { on, readOnly, locked, canGroup, canUngroup } = state;
  if (readOnly) return on === "element" ? [COPY] : [];
  if (on === "canvas") {
    return [
      PASTE,
      { id: "selectAll", label: "انتخاب همه", apart: true },
      { id: "fit", label: t("action.fitToScreen") },
    ];
  }
  if (locked) return [COPY, { id: "toggleLock", label: t("action.unlock"), apart: true }];
  return [
    COPY,
    PASTE,
    { id: "duplicate", label: t("action.duplicate") },
    { id: "bringToFront", label: t("action.bringToFront"), apart: true },
    { id: "sendToBack", label: t("action.sendToBack") },
    ...(canGroup
      ? [{ id: "group", label: t("action.group"), apart: true } as const]
      : canUngroup
        ? [{ id: "ungroup", label: "باز کردن گروه", apart: true } as const]
        : []),
    { id: "toggleLock", label: t("action.lock"), ...(!canGroup && !canUngroup && { apart: true }) },
    { id: "delete", label: t("action.delete"), keys: "Del", apart: true },
  ];
}
