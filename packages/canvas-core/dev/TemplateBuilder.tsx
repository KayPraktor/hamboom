import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useCallback } from "react";

import { clearMeasureCache, HamboomCanvas, toExcalidraw } from "@hamboom/canvas-core";
import { exportBoard, type ExportElement } from "@hamboom/canvas-core/export";
import type { HbElement } from "@hamboom/shared-types";

import { TEMPLATES } from "./templates";
import { createSheet } from "./templates/sheet";

/**
 * کارگاهِ قالب — M7 گامِ ۴٫۵. **کدِ محصولی نیست**؛ `scripts/build-templates.mjs` صدایش می‌زند.
 *
 * در مرورگرِ واقعی ساخته می‌شوند چون جای متن با فونتِ واقعی حساب می‌شود (ADR-017)؛ همان حرف در Node عرضِ دیگری دارد.
 */
export interface BuiltTemplate {
  slug: string;
  title: string;
  description: string;
  category: string;
  elements: HbElement[];
  /** PNGِ گالری، base64. */
  thumbnail: string;
}

const THUMBNAIL_WIDTH = 640;

async function buildTemplates(): Promise<BuiltTemplate[]> {
  // هر دو بخشِ خانواده باید پیش از اندازه‌گیری آمده باشند: لاتین (رقم و فاصله) و فارسی.
  await Promise.all(["board 0123", "سلام"].map((t) => document.fonts.load("20px Excalifont", t)));
  clearMeasureCache();
  const built: BuiltTemplate[] = [];
  for (const { draw, ...meta } of TEMPLATES) {
    const sheet = createSheet(meta.slug);
    draw(sheet);
    const elements = sheet.elements.map(toExcalidraw) as unknown as ExportElement[];
    const width =
      Math.max(...elements.map((e) => e.x + e.width)) - Math.min(...elements.map((e) => e.x));
    const { blob } = await exportBoard({
      elements,
      files: {},
      format: "png",
      scale: THUMBNAIL_WIDTH / width,
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    built.push({ ...meta, elements: sheet.elements, thumbnail: btoa(binary) });
  }
  return built;
}

export function TemplateBuilder() {
  const onReady = useCallback((_api: ExcalidrawImperativeAPI) => {
    (window as unknown as { __hbTemplates: typeof buildTemplates }).__hbTemplates = buildTemplates;
  }, []);
  return (
    <div style={{ blockSize: "100vh" }}>
      <HamboomCanvas onReady={onReady} />
    </div>
  );
}
