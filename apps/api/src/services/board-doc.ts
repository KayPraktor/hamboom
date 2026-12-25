import { hbAppState, hbAsset, hbElement, type HbElement } from "@hamboom/shared-types";
import {
  boardRoots,
  createBoardDoc,
  readAppState,
  readAssets,
  readElement,
  writeAppState,
  writeAsset,
  writeElement,
} from "@hamboom/ydoc-schema";
import * as Y from "yjs";

/**
 * «سند ⇒ بوردِ نو» با **بازسازیِ تمیز** — [ADR-076](../../../../ARCHITECTURE_DECISIONS.md#adr-076). منطقِ خالص، بدونِ دیتابیس.
 *
 * ★★ چرا رونوشتِ بایت‌ها نه: `Y.encodeStateAsUpdate` متنِ عنصرِ **حذف‌شده** را هم می‌بَرد (حذف نرم است تا undo کار کند)، و
 * `Y.mergeUpdates` متنِ بازنویسی‌شده را هم (سنجیده در M7 گامِ ۲٫۴). کسی که کپی را می‌گیرد نباید چیزی را ببیند که صاحبِ بورد پاک کرده.
 */

/** سند شکافِ علّی دارد: بخشی از updateهایش نرسیده و هر کپی از آن بی‌صدا ناقص می‌شد. */
export class IncompleteBoardDocError extends Error {
  constructor() {
    super("سندِ بورد کامل نیست (شکافِ علّی در لاگِ update).");
    this.name = "IncompleteBoardDocError";
  }
}

/** ردیفِ `files`ِ بوردِ نو که جای یک فایلِ مبدأ می‌نشیند. */
export interface CopiedFile {
  fileId: string;
  bucket: string;
  key: string;
}

/** سندِ یک بورد از snapshot و updateهای بعدش، به ترتیب. صداکننده باید `destroy()` کند. */
export function openBoardDoc(parts: readonly Uint8Array[]): Y.Doc {
  const doc = new Y.Doc();
  doc.transact(() => {
    for (const part of parts) Y.applyUpdate(doc, part);
  });
  if (doc.store.pendingStructs !== null || doc.store.pendingDs !== null) {
    doc.destroy();
    throw new IncompleteBoardDocError();
  }
  return doc;
}

/** عنصرهایی که کاربر روی بوم می‌بیند: نه حذف‌شده، و نه آن‌که realtime هنگامِ بارگذاری کنار می‌گذارد. */
function visibleElements(doc: Y.Doc): HbElement[] {
  const visible: HbElement[] = [];
  for (const [id, value] of boardRoots(doc).elements.entries()) {
    if (!(value instanceof Y.Map)) continue;
    const element = readElement(value);
    if (element.isDeleted || element.id !== id) continue;
    if (hbElement.safeParse(element).success) visible.push(element);
  }
  return visible;
}

/** شناسه‌ی فایلِ تصویرهای دیدنی. ⚠️ این‌ها را **کاربر** در سند نوشته؛ تا با ردیفِ `files` تطبیق نخورند اعتباری ندارند. */
export function visibleFileIds(doc: Y.Doc): string[] {
  const ids = visibleElements(doc).flatMap((e) =>
    e.type === "image" && e.fileId !== null ? [e.fileId] : [],
  );
  return [...new Set(ids)];
}

/**
 * بایت‌های سندِ بوردِ نو: همان محتوای دیدنی، بدونِ تاریخچه.
 *
 * `files` شناسه‌ی فایلِ مبدأ را به ردیفِ نو نگاشت می‌کند (M7-D7). فایلی که در آن نیست مالِ این بورد نبوده و همان شناسه می‌مانَد.
 * سنجاقِ کامنت نمی‌آید: متن و گفت‌وگویش در بوردِ مبدأ است.
 */
export function cleanBoardDoc(source: Y.Doc, files: ReadonlyMap<string, CopiedFile>): Uint8Array {
  const elements = visibleElements(source);
  const shown = new Set(elements.flatMap((e) => (e.type === "image" ? [e.fileId] : [])));
  const appState = hbAppState.safeParse(readAppState(boardRoots(source).appState));

  const copy = createBoardDoc();
  const roots = boardRoots(copy);
  copy.transact(() => {
    for (const element of elements) {
      const file = element.type === "image" ? files.get(element.fileId ?? "") : undefined;
      writeElement(
        roots.elements,
        file === undefined ? element : ({ ...element, fileId: file.fileId } as HbElement),
      );
    }
    for (const raw of readAssets(boardRoots(source).assets)) {
      const asset = hbAsset.safeParse(raw);
      if (!asset.success || !shown.has(asset.data.fileId)) continue;
      writeAsset(roots.assets, { ...asset.data, ...files.get(asset.data.fileId) });
    }
    if (appState.success) writeAppState(roots.appState, appState.data);
  });
  const bytes = Y.encodeStateAsUpdate(copy);
  copy.destroy();
  return bytes;
}
