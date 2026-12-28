import type { ReactElement } from "react";

import type { ToolId } from "./toolbar-tools";

/**
 * آیکون‌های نوار ابزار — SVGهای درون‌خطیِ خودمان (۲۴×۲۴، `currentColor`).
 *
 * عمداً مینیمال و بدونِ وابستگی به مجموعه‌ی آیکونِ خارجی (P1/P2). هندسه است، نه متن جهت‌دار، پس با RTL کاری ندارد؛ پیکانِ
 * واگرد و ازنو هم مثلِ همه‌ی برنامه‌ها چرخشِ زمان را نشان می‌دهد و آینه نمی‌شود.
 */

const S = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export type ToolbarIconId = ToolId | "more" | "undo" | "redo";

const ICONS: Record<ToolbarIconId, ReactElement> = {
  select: (
    <svg {...S}>
      <path d="M5.5 4.5 18.8 10.2 12.9 12.6 10.4 18.5Z" />
    </svg>
  ),
  hand: (
    <svg {...S}>
      <path d="M8 13V6.4a1.4 1.4 0 0 1 2.8 0V11M10.8 11V5a1.4 1.4 0 0 1 2.8 0v6M13.6 11V6.2a1.4 1.4 0 0 1 2.8 0V12M16.4 9.4a1.4 1.4 0 0 1 2.8 0v4.8a6 6 0 0 1-6 6h-.9a6 6 0 0 1-4.8-2.4l-3-4.1a1.4 1.4 0 0 1 2.2-1.7L8 13.2" />
    </svg>
  ),
  sticky: (
    <svg {...S}>
      <path d="M6 4.5h12A1.5 1.5 0 0 1 19.5 6v8L14 19.5H6A1.5 1.5 0 0 1 4.5 18V6A1.5 1.5 0 0 1 6 4.5Z" />
      <path d="M19.5 14h-4a1.5 1.5 0 0 0-1.5 1.5v4" />
    </svg>
  ),
  text: (
    <svg {...S}>
      <path d="M5.5 8V5.5h13V8M12 5.5v13M9.5 18.5h5" />
    </svg>
  ),
  shape: (
    <svg {...S}>
      <circle cx="15.2" cy="8.8" r="5" />
      <path d="M10.3 10H5.5A1.5 1.5 0 0 0 4 11.5v7A1.5 1.5 0 0 0 5.5 20h7a1.5 1.5 0 0 0 1.5-1.5v-4.8" />
    </svg>
  ),
  connector: (
    <svg {...S}>
      <path d="M5.5 18.5 18.2 5.8M10.5 5.5h8v8" />
    </svg>
  ),
  pen: (
    <svg {...S}>
      <path d="m4.5 19.5 1.1-4.6L16 4.5a1.7 1.7 0 0 1 2.4 0l1.1 1.1a1.7 1.7 0 0 1 0 2.4L9.1 18.4ZM13.8 6.7l3.5 3.5" />
    </svg>
  ),
  image: (
    <svg {...S}>
      <rect x="3.8" y="5" width="16.4" height="14" rx="2" />
      <circle cx="8.6" cy="9.6" r="1.4" />
      <path d="m4.4 17 4-3.9a1.2 1.2 0 0 1 1.7 0l2.3 2.2 2.9-2.8a1.2 1.2 0 0 1 1.7 0l3 2.9" />
    </svg>
  ),
  frame: (
    <svg {...S}>
      <path d="M7.5 3.8v16.4M16.5 3.8v16.4M3.8 7.5h16.4M3.8 16.5h16.4" />
    </svg>
  ),
  comment: (
    <svg {...S}>
      <path d="M6 4.8h12a2 2 0 0 1 2 2v7.4a2 2 0 0 1-2 2h-5.3l-4 3.6v-3.6H6a2 2 0 0 1-2-2V6.8a2 2 0 0 1 2-2Z" />
    </svg>
  ),
  eraser: (
    <svg {...S}>
      <path d="m9 19.5-4.1-4.1a1.6 1.6 0 0 1 0-2.3l7.9-7.9a1.6 1.6 0 0 1 2.3 0l4 4a1.6 1.6 0 0 1 0 2.3l-8 8ZM8.8 9.2l6.3 6.3M11 19.5h8.5" />
    </svg>
  ),
  laser: (
    <svg {...S}>
      <circle cx="12" cy="12" r="2.6" />
      <path d="M12 3.5v2.8M12 17.7v2.8M3.5 12h2.8M17.7 12h2.8M6 6l1.9 1.9M16.1 16.1 18 18M18 6l-1.9 1.9M7.9 16.1 6 18" />
    </svg>
  ),
  more: (
    <svg {...S}>
      <path d="M12 5.5v13M5.5 12h13" />
    </svg>
  ),
  undo: (
    <svg {...S}>
      <path d="M8.8 5 4.5 9.3l4.3 4.3M5 9.3h9.2a4.8 4.8 0 0 1 0 9.6h-3.7" />
    </svg>
  ),
  redo: (
    <svg {...S}>
      <path d="m15.2 5 4.3 4.3-4.3 4.3M19 9.3H9.8a4.8 4.8 0 0 0 0 9.6h3.7" />
    </svg>
  ),
};

export function toolIcon(id: ToolbarIconId): ReactElement {
  return ICONS[id];
}
