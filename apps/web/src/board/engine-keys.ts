/**
 * کارهای خودِ موتور، از منوی ما.
 *
 * موتور برای این کارها تابعِ عمومی ندارد، ولی کلیدش را دارد؛ همان کلید را به خودش می‌دهیم. بازنویسی‌شان خطرناک بود: موتور هنگامِ حذف و تکثیر
 * متنِ داخلِ شکل، پیکانِ وصل، گروه و فریم را هم درست می‌کند.
 */
export type EngineAction =
  | "duplicate"
  | "delete"
  | "selectAll"
  | "group"
  | "ungroup"
  | "toggleLock"
  | "bringToFront"
  | "sendToBack"
  | "write";

interface EngineKey {
  key?: string;
  code?: string;
  shift?: true;
  /** جلو و عقب روی مک به‌جای Shift دکمه‌ی Option می‌خواهد. */
  altOnMac?: true;
  bare?: true;
}

const KEYS: Record<EngineAction, EngineKey> = {
  duplicate: { key: "d" },
  delete: { key: "Delete", bare: true },
  selectAll: { key: "a" },
  group: { key: "g" },
  ungroup: { key: "G", shift: true },
  toggleLock: { key: "l", shift: true },
  bringToFront: { code: "BracketRight", shift: true, altOnMac: true },
  sendToBack: { code: "BracketLeft", shift: true, altOnMac: true },
  // نوشته‌ی چیزِ انتخاب‌شده را باز می‌کند.
  write: { key: "Enter", bare: true },
};

/** همان آزمونی که خودِ موتور برای «مک است؟» دارد. */
const isMac = () => /Mac|iPod|iPhone|iPad/.test(navigator.platform);

export const engineRoot = (pane: Element) => pane.querySelector<HTMLElement>(".excalidraw");

export function runEngineAction(pane: Element, action: EngineAction): void {
  const { key = "", code = "", shift = false, altOnMac = false, bare = false } = KEYS[action];
  const mac = isMac();
  engineRoot(pane)?.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      code,
      ctrlKey: !bare && !mac,
      metaKey: !bare && mac,
      shiftKey: shift && !(mac && altOnMac),
      altKey: mac && altOnMac,
      bubbles: true,
      cancelable: true,
    }),
  );
}
