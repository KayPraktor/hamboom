/**
 * خروجیِ بورد (PNG · SVG · PDF) — M7 فازِ ۳.
 *
 * ⚠️ عمداً از `@hamboom/canvas-core` بازصادر **نمی‌شود**: این زیرمسیر فونتِ فارسی را درون‌خطی دارد و مصرف‌کننده باید
 * با `import()` تنبل بارش کند، وگرنه هر بازکردنِ بورد هزینه‌ی خروجی‌ای را می‌دهد که شاید هرگز گرفته نشود.
 */
export { fitExportSize, HB_EXPORT_MAX_PIXELS } from "./export-size";
export type { ExportElement, ExportScope } from "./export-scope";
export { exportBoard } from "./export-board";
export type { ExportBoardOptions, ExportedBoard, ExportFormat } from "./export-board";
