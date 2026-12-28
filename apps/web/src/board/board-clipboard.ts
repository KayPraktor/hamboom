import { engineRoot } from "./engine-keys.ts";

/**
 * کپی و چسباندن از منو. خودِ موتور هر دو را فقط از رویدادِ مرورگر می‌شناسد، و مرورگر آن را فقط برای Ctrl+C و Ctrl+V می‌دهد؛ پس رویدادش را
 * خودمان می‌سازیم. هر دو در خطا پرتاب می‌کنند: مرورگر می‌تواند اجازه ندهد.
 */

function send(pane: Element, type: "copy" | "paste", clipboardData: DataTransfer): void {
  engineRoot(pane)?.dispatchEvent(
    new ClipboardEvent(type, { clipboardData, bubbles: true, cancelable: true }),
  );
}

/** مرورگر ردِ دسترسی را همان لحظه می‌گوید؛ این فقط برای رسیدنِ آن جواب است. */
const REFUSAL_MS = 200;

export async function copySelection(pane: Element): Promise<void> {
  const data = new DataTransfer();
  send(pane, "copy", data);
  await new Promise((resolve) => setTimeout(resolve, REFUSAL_MS));
  // موتور خودش در حافظه‌ی سیستم می‌نویسد؛ فقط وقتی نتواند متن را در رویداد می‌گذارد، و رویدادِ ساختگی به جایی نمی‌رسد.
  if (data.types.length > 0) throw new Error("مرورگر اجازه‌ی نوشتن در حافظه نداد.");
}

/** در همان نقطه می‌چسبانَد؛ `x` و `y` مختصاتِ پنجره. */
export async function pasteAt(pane: Element, x: number, y: number): Promise<void> {
  const data = new DataTransfer();
  for (const item of await navigator.clipboard.read()) {
    for (const type of item.types) {
      const blob = await item.getType(type);
      if (type.startsWith("text/")) data.setData(type, await blob.text());
      else data.items.add(new File([blob], `clipboard.${type.split("/")[1]}`, { type }));
    }
  }
  // موتور در آخرین جایی که ماوس را دیده می‌چسبانَد، و ماوس حالا روی گزینه‌ی منو است.
  document.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y }));
  send(pane, "paste", data);
}
