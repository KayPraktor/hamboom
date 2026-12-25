/// <reference types="vite/client" />
import { exportToCanvas, exportToSvg } from "@excalidraw/excalidraw";
import type { BinaryFiles, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useCallback } from "react";

import {
  clearMeasureCache,
  createConnector,
  createFontString,
  createFrame,
  createImage,
  createShape,
  createSticky,
  createText,
  HamboomCanvas,
  measureLineWidth,
  toExcalidraw,
} from "@hamboom/canvas-core";
import {
  exportBoard,
  fitExportSize,
  type ExportBoardOptions,
  type ExportElement,
} from "@hamboom/canvas-core/export";
import type { HbElement } from "@hamboom/shared-types";

import { buildScene } from "./bench-scene";

/**
 * نیمکتِ خروجی — M7 فازِ ۲ و ۳. **کدِ محصولی نیست.**
 *
 * رابطی ندارد: `e2e/export.spec.ts` درستیِ خروجی را از راهِ `window.__hbExport` می‌سنجد و
 * `scripts/export-probe.mjs` زمان و حافظه را. خودِ خروجی همان `exportBoard`ِ محصول است.
 */

const PROBE_FILE_ID = "probe-image";
/** رنگی که هیچ‌جای دیگرِ بورد نیست، تا «تصویر داخلِ خروجی هست» قابلِ سنجش باشد. */
const PROBE_IMAGE_COLOR = "#ff00aa";

let scene: ExportElement[] = [];
let files: BinaryFiles = {};

/** متنِ آزاد با عرضِ واقعی — در محصول موتور هنگامِ تایپ حسابش می‌کند. */
function measuredText(x: number, y: number, text: string, fontSize = 20): HbElement {
  const width = measureLineWidth(text, createFontString(fontSize, "Excalifont"));
  return { ...createText({ x, y, text, fontSize, authorId: "probe" }), width };
}

function persianBoard(): HbElement[] {
  const canvas = document.createElement("canvas");
  canvas.width = 200;
  canvas.height = 100;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = PROBE_IMAGE_COLOR;
  ctx.fillRect(0, 0, 200, 100);
  files = {
    [PROBE_FILE_ID]: {
      id: PROBE_FILE_ID,
      mimeType: "image/png",
      dataURL: canvas.toDataURL("image/png"),
      created: 1,
    },
  } as unknown as BinaryFiles;

  const sticky = createSticky({ x: 0, y: 0, text: "سلام هم‌بوم", authorId: "probe" });
  const card = createShape({
    shape: "rectangle",
    x: 420,
    y: 20,
    width: 200,
    height: 120,
    text: "کارتِ پرداخت",
    authorId: "probe",
  });
  const box = (e: HbElement) => ({ x: e.x, y: e.y, width: e.width, height: e.height });
  const [stickyBox, cardBox] = [sticky.elements[0]!, card.elements[0]!];
  return [
    ...sticky.elements,
    ...card.elements,
    createConnector({
      start: { elementId: stickyBox.id, box: box(stickyBox) },
      end: { elementId: cardBox.id, box: box(cardBox) },
      authorId: "probe",
    }),
    measuredText(0, 300, "این یک board برای team ماست"),
    measuredText(0, 350, "آیا این درست است؟ (داخلِ پرانتز) بله!"),
    // اولین حرفِ قوی لاتین است ولی اکثریت فارسی — جهتِ ما و موتور اینجا از هم جدا می‌شوند.
    measuredText(0, 400, "board تیمِ محصول برای برنامه‌ریزی"),
    measuredText(0, 450, "plain Latin control"),
    createImage({
      fileId: PROBE_FILE_ID,
      x: 420,
      y: 300,
      width: 200,
      height: 100,
      status: "saved",
      authorId: "probe",
    }),
    createFrame({ x: 700, y: 40, width: 300, height: 200, name: "قابِ اول", authorId: "probe" }),
    // نیمی از این شکل از لبه‌ی فریم بیرون است؛ خروجیِ «فقط این فریم» باید رویش ببُرد.
    {
      ...createShape({ shape: "rectangle", x: 900, y: 100, width: 200, authorId: "probe" })
        .elements[0]!,
      strokeColor: "#0000ff",
      backgroundColor: "#0000ff",
      fillStyle: "solid",
    } as HbElement,
  ];
}

type RunOptions = Omit<ExportBoardOptions, "elements" | "files">;

/** خودِ محصول. بایت‌ها با base64 به Node می‌روند تا همان‌جا نوشته و باز شوند. */
async function run(options: RunOptions) {
  const started = performance.now();
  const { blob, scale, missingImages } = await exportBoard({ ...options, elements: scene, files });
  const ms = performance.now() - started;
  const dataUrl = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
  return {
    base64: dataUrl.slice(dataUrl.indexOf(",") + 1),
    type: blob.type,
    scale,
    missingImages,
    ms,
  };
}

/** همان کار بدونِ برگرداندنِ بایت‌ها، برای سنجشِ حافظه. */
async function measure(options: RunOptions) {
  const started = performance.now();
  const { blob, scale } = await exportBoard({ ...options, elements: scene, files });
  return { bytes: blob.size, scale, ms: performance.now() - started };
}

const APP_STATE = { exportBackground: true, viewBackgroundColor: "#ffffff" };

/** SVGِ دست‌نخورده‌ی موتور — کنترل: سنجه‌ی «متن سرِ جایش است» باید این یکی را رد کند. */
async function engineSvg(): Promise<string> {
  const svg = await exportToSvg({ elements: scene, files, appState: APP_STATE });
  return new XMLSerializer().serializeToString(svg);
}

/** آیا بومِ خامِ موتور، بدونِ نگهبانِ ما، در این مقیاس رنگ می‌گیرد؟ */
async function engineCanvasIsPainted(scale: number): Promise<boolean> {
  const canvas: HTMLCanvasElement = await exportToCanvas({
    elements: scene,
    files,
    appState: APP_STATE,
    getDimensions: (width: number, height: number) =>
      fitExportSize(width, height, scale, Number.POSITIVE_INFINITY),
  });
  const ctx = canvas.getContext("2d");
  const painted = ctx?.getImageData(canvas.width - 2, canvas.height - 2, 1, 1).data[3] === 255;
  canvas.width = 0;
  canvas.height = 0;
  return painted;
}

const probe = {
  async usePersianBoard(): Promise<{ id: string; text?: string; name?: string }[]> {
    // عرضِ عنصر باید با فونتِ نهایی حساب شود (ADR-017)؛ فاصله و نقطه‌گذاری هم از فونتِ لاتین می‌آیند.
    // در کنترلِ P2 دارایی‌ها عمداً ۴۰۴ اند و بارگذاری رد می‌شود.
    await document.fonts.load("20px Excalifont", "board").catch(() => []);
    clearMeasureCache();
    scene = persianBoard().map(toExcalidraw) as unknown as ExportElement[];
    return scene.map(({ id, ...rest }) => ({
      id,
      text: (rest as { text?: string }).text,
      name: (rest as { name?: string }).name,
    }));
  },
  useGrid(target: number): number {
    files = {};
    scene = buildScene(target) as ExportElement[];
    return scene.length;
  },
  forgetFiles(): void {
    files = {};
  },
  /** جعبه‌ی هر متنِ آزاد در مختصاتِ صحنه — مرجعِ «آیا متن سرِ جایش است». */
  textBoxes(): { text: string; left: number; right: number }[] {
    return scene
      .map((e) => e as ExportElement & { text?: string; containerId?: string | null })
      .filter((e) => e.text !== undefined && !e.containerId)
      .map((e) => ({ text: e.text!, left: e.x, right: e.x + e.width }));
  },
  run,
  measure,
  engineSvg,
  engineCanvasIsPainted,
};

export type ExportProbeApi = typeof probe;

export function ExportProbe() {
  const onReady = useCallback((_api: ExcalidrawImperativeAPI) => {
    (window as unknown as { __hbExport: ExportProbeApi }).__hbExport = probe;
  }, []);
  return (
    <div style={{ blockSize: "100vh" }}>
      <HamboomCanvas onReady={onReady} />
    </div>
  );
}
