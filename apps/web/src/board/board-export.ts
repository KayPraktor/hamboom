import type { HamboomCanvasProps } from "@hamboom/canvas-core";
// ⚠️ فقط **نوع**: خودِ این زیرمسیر فونت را درون‌خطی دارد و پایین با `import()` تنبل بار می‌شود.
import type {
  ExportBoardOptions,
  ExportedBoard,
  ExportFormat,
  ExportScope,
} from "@hamboom/canvas-core/export";
import { formatNumber } from "@hamboom/i18n";

type CanvasApi = Parameters<NonNullable<HamboomCanvasProps["onReady"]>>[0];

/** آنچه کاربر در پنلِ خروجی انتخاب کرده. */
export interface ExportRequest {
  format: ExportFormat;
  scope: ExportScope;
  scale: number;
  transparent: boolean;
}

const MAX_NAME_LENGTH = 100;
/** تصویرِ کارتِ صفحه‌ی اول: دو برابرِ جایی که روی کارت می‌گیرد، تا روی نمایشگرِ پُرتراکم هم تیز باشد. */
const PREVIEW_PIXELS = 480 * 300;

/** نامِ فایل از عنوانِ بورد. نیم‌فاصله می‌مانَد، چون بخشی از خودِ واژه‌ی فارسی است. */
export function exportFileName(title: string, format: ExportFormat): string {
  const clean = title
    // نویسه‌های جهت نامرئی‌اند و می‌توانند پسوندِ فایل را جابه‌جا نشان بدهند.
    .replace(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    // آنچه ویندوز در نامِ فایل نمی‌پذیرد، به‌علاوه‌ی نویسه‌های کنترلی.
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, " ")
    .replace(/\s+/g, " ");
  const short = Array.from(clean).slice(0, MAX_NAME_LENGTH).join("");
  return `${short.replace(/^[\s.]+|[\s.]+$/g, "") || "بورد"}.${format}`;
}

/** آنچه کاربر باید درباره‌ی فایلی که گرفت بداند؛ `null` یعنی همان است که خواسته بود. */
export function exportWarning(
  request: Pick<ExportRequest, "format" | "scale">,
  result: Pick<ExportedBoard, "scale" | "missingImages">,
): string | null {
  const warnings: string[] = [];
  if (request.format !== "svg" && result.scale < request.scale) {
    const [wanted, got] = [request.scale, Number(result.scale.toPrecision(2))].map(formatNumber);
    warnings.push(
      `این بخش برای وضوحِ ${wanted!}× بزرگ بود و فایل با وضوحِ ${got!}× ساخته شد. ` +
        "برای کیفیتِ کامل SVG بگیرید یا فقط یک فریم را انتخاب کنید.",
    );
  }
  if (result.missingImages > 0) {
    warnings.push(
      `${formatNumber(result.missingImages)} تصویر هنوز بارگیری نشده بود و در فایل جایش خالی است.`,
    );
  }
  return warnings.length > 0 ? warnings.join(" ") : null;
}

function saveFile(blob: Blob, name: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  // دانلود بعد از برگشتنِ click شروع می‌شود؛ آزادکردنِ فوریِ نشانی در بعضی مرورگرها فایل را نصفه می‌گذارد.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** تصویرِ کوچکِ کلِ بورد به شکلِ نشانیِ `data:`. بوردِ بی‌عنصر خطا می‌دهد. */
export async function renderBoardPreview(
  scene: Pick<ExportBoardOptions, "elements" | "files">,
): Promise<string> {
  const { exportBoard } = await import("@hamboom/canvas-core/export");
  const { blob } = await exportBoard({
    ...scene,
    format: "png",
    scale: 2,
    maxPixels: PREVIEW_PIXELS,
  });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error!);
    reader.readAsDataURL(blob);
  });
}

/** بورد را می‌سازد و دانلود می‌کند؛ خروجی‌اش هشداری است که باید به کاربر نشان داده شود. */
export async function downloadBoard(
  api: CanvasApi,
  request: ExportRequest,
  title: string,
): Promise<string | null> {
  const { exportBoard } = await import("@hamboom/canvas-core/export");
  // ساختنِ بوردِ بزرگ یکی دو ثانیه رشته‌ی اصلی را می‌گیرد؛ «در حال ساخت…» باید پیش از آن کشیده شده باشد.
  await new Promise((resolve) => setTimeout(resolve, 50));
  const options: ExportBoardOptions = {
    ...request,
    elements: api.getSceneElements(),
    files: api.getFiles(),
    title,
  };
  const result = await exportBoard(options);
  saveFile(result.blob, exportFileName(title, request.format));
  return exportWarning(request, result);
}
