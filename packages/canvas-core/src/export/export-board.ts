/// <reference types="vite/client" />
import { exportToCanvas, exportToSvg } from "@excalidraw/excalidraw";
import type { BinaryFiles } from "@excalidraw/excalidraw/types";
// درون‌خطی، نه نشانی: این پکیج شبکه ندارد و خروجی نباید به یک درخواستِ دیگر وابسته باشد.
import vazirmatn from "@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2?inline";

import { getKind } from "../elements/mapping";
import {
  elementsInScope,
  frameNameLabels,
  type ExportElement,
  type ExportScope,
} from "./export-scope";
import { fitExportSize, HB_EXPORT_MAX_PIXELS } from "./export-size";
import { encodePdf } from "./pdf";
import { repairSvgText } from "./svg-text";

export type ExportFormat = "png" | "svg" | "pdf";

export interface ExportBoardOptions {
  /** `api.getSceneElements()` */
  elements: readonly ExportElement[];
  /** `api.getFiles()` */
  files: BinaryFiles;
  format: ExportFormat;
  /** پیش‌فرض: کلِ بورد. */
  scope?: ExportScope;
  /** پیکسل برای هر واحدِ صحنه، برای PNG و PDF. SVG برداری است و مقیاس ندارد. */
  scale?: number;
  /** PDF شفافیت ندارد و همیشه روی سفید می‌نشیند. */
  transparent?: boolean;
  /** عنوانِ داخلِ PDF. */
  title?: string;
  /** سقفِ مساحت؛ فقط برای آزمودنِ تلاشِ دوباره عوض می‌شود. */
  maxPixels?: number;
}

export interface ExportedBoard {
  blob: Blob;
  /** مقیاسِ واقعی. کمتر از خواسته‌شده یعنی بورد از سقف بزرگ‌تر بود و باید به کاربر گفته شود. */
  scale: number;
  /** تصویرهایی که باینریشان هنوز نرسیده و در خروجی جایشان خالی است. */
  missingImages: number;
}

/** تایپ‌های `exportTo*` در ۰٫۱۸٫۱ به مسیری اشاره می‌کنند که در بسته نیست و `any` می‌شوند؛ شکلِ واقعی اینجاست. */
interface EngineExport {
  elements: readonly ExportElement[];
  files: BinaryFiles;
  appState: Record<string, unknown>;
  exportingFrame: ExportElement | null;
}

const MAX_ATTEMPTS = 4;
/** ۱۰۰ ⇒ ۴۰ ⇒ ۱۶ مگاپیکسل: پله‌ی سوم زیرِ سقفِ ۱۶٫۷ مگاپیکسلیِ شناخته‌شده‌ی Safariِ موبایل است. */
const RETRY_SHRINK = 2.5;

/**
 * آیا این بوم واقعاً پیکسل نگه می‌دارد؟
 *
 * بومِ بیش‌ازحد بزرگ در بعضی مرورگرها **بی‌خطا** خالی می‌مانَد. سقفِ ثابت مرورگرهای نسنجیده را نمی‌پوشاند، پس
 * گوشه‌ی دور نوشته، خوانده و برگردانده می‌شود.
 */
function holdsPixels(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const [x, y] = [canvas.width - 1, canvas.height - 1];
  const before = ctx.getImageData(x, y, 1, 1);
  // putImageData از transform و clipِ باقی‌مانده‌ی موتور اثر نمی‌گیرد.
  ctx.putImageData(new ImageData(new Uint8ClampedArray([0, 0, 0, 255]), 1, 1), x, y);
  const held = ctx.getImageData(x, y, 1, 1).data[3] === 255;
  ctx.putImageData(before, x, y);
  return held;
}

/** بوم را می‌سازد و کدگذاری می‌کند؛ اگر مرورگر از پسش برنیامد با مساحتِ کمتر دوباره می‌سازد. */
async function renderRaster(
  scene: EngineExport,
  requestedScale: number,
  maxPixels: number,
  encode: (canvas: HTMLCanvasElement, scale: number) => Promise<Blob | null>,
): Promise<{ blob: Blob; scale: number }> {
  let limit = maxPixels;
  let failure: unknown = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let size: ReturnType<typeof fitExportSize> | null = null;
    let canvas: HTMLCanvasElement | null = null;
    try {
      canvas = (await exportToCanvas({
        ...scene,
        getDimensions: (width: number, height: number) =>
          (size = fitExportSize(width, height, requestedScale, limit)),
      })) as HTMLCanvasElement;
      const { scale } = size!;
      const blob = holdsPixels(canvas) ? await encode(canvas, scale) : null;
      if (blob) return { blob, scale };
    } catch (error) {
      failure = error;
      // پیش از رسیدن به بوم شکسته؛ کوچک‌تر کردن چیزی را درست نمی‌کند.
      if (size === null) throw error;
    } finally {
      // بدونِ این، حافظه‌ی تلاشِ ناموفق تا زباله‌روبیِ بعدی می‌مانَد؛ درست وقتی که کم است.
      if (canvas) canvas.width = canvas.height = 0;
    }
    const { width, height } = size!;
    limit = (width * height) / RETRY_SHRINK;
  }
  throw new Error("مرورگر نتوانست تصویرِ خروجی را بسازد.", { cause: failure });
}

function toPng(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

function toPdf(canvas: HTMLCanvasElement, scale: number, title: string): Promise<Blob> {
  const ctx = canvas.getContext("2d")!;
  const { width, height } = canvas;
  return encodePdf(
    { width, height, readRows: (y, rows) => ctx.getImageData(0, y, width, rows).data },
    { title, pixelsPerUnit: scale },
  );
}

function overlaps(a: ExportElement, b: ExportElement): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** بورد، انتخاب یا یک فریم را به فایل تبدیل می‌کند؛ همه در مرورگر و بی‌هیچ درخواستی. */
export async function exportBoard(options: ExportBoardOptions): Promise<ExportedBoard> {
  const { files, format, scope = { kind: "board" }, scale = 1, title = "" } = options;
  const elements = elementsInScope(options.elements, scope);
  const frame =
    scope.kind === "frame" ? elements.find((element) => element.id === scope.id) : undefined;
  if (elements.length === 0 || (scope.kind === "frame" && !frame)) {
    throw new Error("چیزی برای خروجی نیست.");
  }

  const missingImages = elements.filter((element) => {
    if (getKind(element) !== "image" || (frame && !overlaps(element, frame))) return false;
    const { fileId } = element as { fileId?: string | null };
    return !fileId || !(fileId in files);
  }).length;

  const scene: EngineExport = {
    elements: frame ? elements : [...elements, ...frameNameLabels(elements)],
    files,
    appState: {
      exportBackground: format === "pdf" || !options.transparent,
      viewBackgroundColor: "#ffffff",
      frameRendering: { enabled: true, clip: true, outline: true, name: false },
    },
    exportingFrame: frame ?? null,
  };

  if (format === "svg") {
    const svg = (await exportToSvg(scene)) as SVGSVGElement;
    repairSvgText(svg, vazirmatn);
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
    return { blob, scale: 1, missingImages };
  }

  const raster = await renderRaster(
    scene,
    scale,
    options.maxPixels ?? HB_EXPORT_MAX_PIXELS,
    format === "png" ? toPng : (canvas, used) => toPdf(canvas, used, title),
  );
  return { ...raster, missingImages };
}
