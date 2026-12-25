import type { CanvasInbound } from "@hamboom/canvas-core/sync";
import type { HbAsset, HbElement } from "@hamboom/shared-types";
import {
  boardRoots,
  createBoardDoc,
  readDocument,
  writeAsset,
  writeElement,
} from "@hamboom/ydoc-schema";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";

// ★ خودِ فایل، نه ورودیِ پکیج: ورودی‌اش Excalidraw را هم بار می‌کند که این تست لازمش ندارد و jsdom نمی‌تواند.
import { YjsSyncAdapter } from "../../../../packages/canvas-sync/src/adapter.ts";
import { openVersionDocument, restoreChanges } from "./board-versions.ts";

const box = (id: string, over: Record<string, unknown> = {}): HbElement =>
  ({
    id,
    type: "rectangle",
    index: `a${id}`,
    x: 0,
    isDeleted: false,
    version: 1,
    ...over,
  }) as never;

const photo: HbAsset = {
  fileId: "f1",
  mime: "image/png",
  width: 10,
  height: 10,
  sizeBytes: 100,
  sha256: "0".repeat(64),
  uploadedBy: "u1",
  bucket: "b",
  key: "k",
  createdAt: 1,
};

function docOf(elements: HbElement[], assets: HbAsset[] = []): Y.Doc {
  const doc = createBoardDoc();
  doc.transact(() => {
    for (const element of elements) writeElement(boardRoots(doc).elements, element);
    for (const asset of assets) writeAsset(boardRoots(doc).assets, asset);
  });
  return doc;
}
const read = (elements: HbElement[], assets?: HbAsset[]) => readDocument(docOf(elements, assets));

describe("openVersionDocument", () => {
  it("بایت‌های نسخه را به همان سند برمی‌گردانَد", () => {
    const doc = docOf([box("1"), box("2")], [photo]);
    const opened = openVersionDocument(Y.encodeStateAsUpdate(doc));
    expect(opened).toEqual(readDocument(doc));
    expect(opened.elements).toHaveLength(2);
  });

  it("نسخه‌ی یک بوردِ خالی، سندِ خالی است نه خطا", () => {
    expect(openVersionDocument(Y.encodeStateAsUpdate(new Y.Doc())).elements).toEqual([]);
  });

  it("بایتِ خراب خطا می‌دهد", () => {
    expect(() => openVersionDocument(new Uint8Array([9, 9, 9, 9]))).toThrow();
  });
});

describe("restoreChanges", () => {
  it("عنصرهای نسخه را می‌آورد و هرچه بعدش ساخته شده را حذف می‌کند", () => {
    const live = read([box("1", { x: 50 }), box("2", { isDeleted: true }), box("3")]);
    const version = read([box("1"), box("2")], [photo]);
    expect(restoreChanges(live, version)).toEqual({
      upserted: version.elements,
      deleted: ["3"],
      assets: [photo],
      origin: "local-user",
    });
  });

  it("عنصری که از قبل حذف شده دوباره حذف نمی‌شود", () => {
    const live = read([box("1", { x: 5 }), box("2", { isDeleted: true })]);
    expect(restoreChanges(live, read([box("1")]))?.deleted).toEqual([]);
  });

  it("نسخه‌ی خالی یعنی همه‌چیز حذف می‌شود", () => {
    expect(restoreChanges(read([box("1")]), read([]))).toMatchObject({
      upserted: [],
      deleted: ["1"],
    });
  });

  it("اگر بورد همین حالا همان نسخه باشد کاری نمی‌ماند", () => {
    const live = read([box("1", { x: 7, groupIds: ["g"] }), box("2", { isDeleted: true })]);
    // ترتیبِ متفاوتِ کلیدها همان عنصر است.
    const same = Object.fromEntries(
      Object.entries(box("1", { x: 7, groupIds: ["g"] })).reverse(),
    ) as unknown as HbElement;
    expect(restoreChanges(live, read([same]))).toBeNull();
  });
});

describe("بازگردانی روی آداپتورِ واقعی", () => {
  it("سند را به نسخه می‌رسانَد و یک Ctrl+Z همه‌اش را پس می‌گیرد، نه کارِ قبلی را", async () => {
    const version = read([box("1"), box("2")]);
    const doc = docOf([box("1"), box("2")]);
    const adapter = new YjsSyncAdapter({
      doc,
      user: { id: "u1", displayName: "سارا", color: "#000000", avatarUrl: null },
    });
    const seen: string[] = [];
    const inbound = new Proxy({} as CanvasInbound, {
      get: (_, name) => (changes: { upserted?: HbElement[]; deleted?: string[] }) => {
        if (name === "applyRemoteChanges") {
          seen.push(
            ...changes.upserted!.map((e) => `+${e.id}`),
            ...changes.deleted!.map((id) => `-${id}`),
          );
        }
      },
    });
    const outbound = await adapter.connect(inbound);
    outbound.emitElementChanges({
      upserted: [box("1", { x: 90, version: 2 }), box("3")],
      deleted: ["2"],
      origin: "local-user",
      gestureId: "g1",
    });
    const before = readDocument(doc);

    outbound.emitElementChanges(restoreChanges(before, version)!);
    const alive = () => readDocument(doc).elements.filter((e) => !e.isDeleted);
    expect(alive()).toEqual(version.elements);

    adapter.undo!.undo();
    expect(readDocument(doc)).toEqual(before);
    // و بوم هم خبردار می‌شود، نه فقط سند.
    expect(seen.sort()).toEqual(["+1", "+3", "-2"]);
    adapter.disconnect();
  });
});
