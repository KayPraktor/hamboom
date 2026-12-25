import type { ElementChangeSet } from "@hamboom/canvas-core/sync";
import type { BoardVersion, CreateBoardVersionBody } from "@hamboom/shared-types";
import { type BoardDocument, migrateDocument, readDocument } from "@hamboom/ydoc-schema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Y from "yjs";

import { api } from "../api/client.ts";

/**
 * تاریخچه‌ی نسخه در مرورگر ([ADR-077](../../../../ARCHITECTURE_DECISIONS.md#adr-077)).
 *
 * ★ بازگردانی یک **ویرایشِ معمولیِ** همین کاربر است، نه تعویضِ سند در سرور: یک تبِ باز تعویضِ سند را بی‌صدا پس می‌گرفت
 * (اندازه‌گیریِ فاز ۲). پس به همه‌ی تب‌ها می‌رسد و با یک Ctrl+Z برمی‌گردد.
 */

export function openVersionDocument(bytes: Uint8Array): BoardDocument {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, bytes);
    // سندِ تهی migration نمی‌خواهد؛ همان قاعده‌ی سرور.
    if (doc.store.clients.size > 0) migrateDocument(doc);
    return readDocument(doc);
  } finally {
    doc.destroy();
  }
}

/** متنِ یکسان برای دو مقدارِ برابر، با هر ترتیبی از کلیدها. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_, inner: unknown) =>
    inner !== null && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner,
  );
}

/**
 * تغییری که `live` را به `version` می‌رسانَد؛ `null` یعنی همین حالا یکی‌اند.
 *
 * ⚠️ عمداً `gestureId` ندارد: تغییرِ بی‌ژست فوری و در یک تراکنش نوشته می‌شود و ورودیِ undoِ خودش را می‌گیرد.
 */
export function restoreChanges(
  live: BoardDocument,
  version: BoardDocument,
): ElementChangeSet | null {
  const wanted = new Set(version.elements.map(({ id }) => id));
  const deleted = live.elements
    .filter((e) => !e.isDeleted && !wanted.has(e.id))
    .map(({ id }) => id);
  const current = new Map(live.elements.map((e) => [e.id, canonical(e)]));
  if (deleted.length === 0 && version.elements.every((e) => current.get(e.id) === canonical(e))) {
    return null;
  }
  return { upserted: version.elements, deleted, assets: version.assets, origin: "local-user" };
}

/** نسخه را سرور از آنچه ذخیره شده می‌سازد، پس تا ذخیره نشده نه نسخه می‌شود گرفت و نه بازگردانی امن است. */
export const NOT_SAVED_YET = "آخرین تغییرها هنوز ذخیره نشده؛ چند لحظه صبر کنید.";

const KIND_TITLE: Record<BoardVersion["kind"], string> = {
  auto: "نسخه‌ی خودکار",
  manual: "نسخه‌ی دستی",
  pre_restore: "پیش از بازگردانی",
};

export const versionTitle = (version: Pick<BoardVersion, "kind" | "label">): string =>
  version.label ?? KIND_TITLE[version.kind];

const versionsKey = (boardId: string) => ["board-versions", boardId] as const;

export function useBoardVersions(boardId: string) {
  return useQuery({
    queryKey: versionsKey(boardId),
    queryFn: () => api.boards.versions(boardId),
    select: (data) => data.versions,
  });
}

export function useCreateBoardVersion(boardId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateBoardVersionBody) => api.boards.createVersion(boardId, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: versionsKey(boardId) }),
  });
}

/** محتوای نسخه هرگز عوض نمی‌شود، پس یک بار گرفتن کافی است. */
export function useVersionDocument(boardId: string, versionId: string) {
  return useQuery({
    queryKey: ["board-version", boardId, versionId],
    queryFn: async () => openVersionDocument(await api.boards.versionSnapshot(boardId, versionId)),
    staleTime: Infinity,
  });
}
