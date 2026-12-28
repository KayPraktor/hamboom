import {
  type HbPen,
  HB_STICKY_PALETTE,
  type ToolbarProps,
  type ToolId,
  toolIcon,
} from "@hamboom/canvas-core";
import { t } from "@hamboom/i18n";
import type { HbStickyColor } from "@hamboom/shared-types";
import type { ReactNode } from "react";

import type { ShapeKind } from "./board-shapes.ts";
import { choice, icon, inkColors, widths } from "./picker-parts.tsx";

/** پیکان یا خطِ ساده؛ هر دو نوعِ نیتیوِ موتورند. */
export type ConnectorKind = "arrow" | "line";

interface Variant<T extends string> {
  kind: T;
  label: string;
  icon: ReactNode;
}

export const SHAPE_VARIANTS: readonly Variant<ShapeKind>[] = [
  {
    kind: "rectangle",
    label: "مستطیل",
    icon: icon(<rect x="3.5" y="6" width="17" height="12" rx="3.5" />),
  },
  {
    kind: "sharpRectangle",
    label: "مستطیلِ گوشه‌تیز",
    icon: icon(<path d="M3.5 6h17v12h-17Z" strokeLinejoin="miter" />),
  },
  { kind: "ellipse", label: "بیضی", icon: icon(<ellipse cx="12" cy="12" rx="8.3" ry="6.3" />) },
  { kind: "diamond", label: "لوزی", icon: icon(<path d="m12 4 8 8-8 8-8-8Z" />) },
  { kind: "triangle", label: "مثلث", icon: icon(<path d="m12 5 8.5 14h-17Z" />) },
  {
    kind: "parallelogram",
    label: "متوازی‌الاضلاع",
    icon: icon(<path d="M7.5 6.5h13l-4 11h-13Z" />),
  },
  {
    kind: "hexagon",
    label: "شش‌ضلعی",
    icon: icon(<path d="M7.7 5h8.6l4.2 7-4.2 7H7.7l-4.2-7Z" />),
  },
  {
    kind: "star",
    label: "ستاره",
    icon: icon(
      <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z" />,
    ),
  },
];
/** دو ردیفِ چهارتایی. */
const SHAPE_ROWS = [SHAPE_VARIANTS.slice(0, 4), SHAPE_VARIANTS.slice(4)];

export const CONNECTOR_VARIANTS: readonly Variant<ConnectorKind>[] = [
  { kind: "arrow", label: "پیکان", icon: icon(<path d="M4.5 12h14.5M13.5 6.5 19 12l-5.5 5.5" />) },
  { kind: "line", label: "خط", icon: icon(<path d="M5 19 19 5" />) },
];

export interface ToolFlyoutOptions {
  activeTool: ToolId;
  stickyColor: HbStickyColor;
  shapeKind: ShapeKind;
  connectorKind: ConnectorKind;
  pen: HbPen;
  onPickSticky: (color: HbStickyColor) => void;
  onPickShape: (kind: ShapeKind) => void;
  onPickConnector: (kind: ConnectorKind) => void;
  onPickPen: (pen: HbPen) => void;
  onSelectTool: ToolbarProps["onSelectTool"];
}

/**
 * انتخابگرِ ابزارِ روشن، برای `flyout`ِ نوار؛ `null` یعنی این ابزار انتخابی ندارد.
 *
 * تابع است نه کامپوننت، چون نوار باید **پیش از** رندر بداند چیزی هست یا نه، وگرنه یک کارتِ خالی کنارِ دکمه می‌مانَد.
 */
export function toolFlyout(options: ToolFlyoutOptions): ReactNode {
  const { activeTool, stickyColor, shapeKind, connectorKind, pen, onSelectTool } = options;
  switch (activeTool) {
    case "sticky":
      return (
        <div className="board-palette" role="group" aria-label="رنگِ استیکی">
          {HB_STICKY_PALETTE.map((swatch) => (
            <button
              key={swatch.key}
              type="button"
              className="board-swatch"
              style={{ background: swatch.bg }}
              title={swatch.nameFa}
              aria-label={swatch.nameFa}
              aria-pressed={stickyColor === swatch.key}
              onClick={() => options.onPickSticky(swatch.key)}
            />
          ))}
        </div>
      );
    case "shape":
    case "connector":
      return (
        <div className="board-variants" role="group" aria-label={t("tool.shapes")}>
          <div className="board-variants__rows">
            {SHAPE_ROWS.map((row) => (
              <div key={row[0]!.kind} className="board-choices">
                {row.map(({ kind, label, icon }) =>
                  choice(label, icon, activeTool === "shape" && shapeKind === kind, () =>
                    options.onPickShape(kind),
                  ),
                )}
              </div>
            ))}
          </div>
          <div className="board-choices">
            {CONNECTOR_VARIANTS.map(({ kind, label, icon }) =>
              choice(label, icon, activeTool === "connector" && connectorKind === kind, () =>
                options.onPickConnector(kind),
              ),
            )}
          </div>
        </div>
      );
    case "pen":
    case "eraser":
      return (
        <div className="board-variants" role="group" aria-label={t("tool.pen")}>
          <div className="board-choices">
            {(["pen", "eraser"] as const).map((tool) =>
              choice(t(`tool.${tool}`), toolIcon(tool), activeTool === tool, () =>
                onSelectTool(tool),
              ),
            )}
          </div>
          {activeTool === "pen" && (
            <>
              {widths("ضخامتِ قلم", pen.width, (width) => options.onPickPen({ ...pen, width }))}
              {inkColors(
                "رنگِ قلم",
                pen.color,
                (color) => options.onPickPen({ ...pen, color }),
                "board-palette",
              )}
            </>
          )}
        </div>
      );
    default:
      return null;
  }
}
