import type { HbElement } from "@hamboom/shared-types";
import {
  boardRoots,
  createBoardDoc,
  getSchemaVersion,
  readCommentPins,
  readDocument,
  SCHEMA_VERSION,
  writeAppState,
  writeAsset,
  writeCommentPin,
  writeElement,
} from "@hamboom/ydoc-schema";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";

import {
  cleanBoardDoc,
  IncompleteBoardDocError,
  openBoardDoc,
  visibleFileIds,
} from "./board-doc.ts";

/**
 * «سند ⇒ بوردِ نو» — [ADR-076](../../../../ARCHITECTURE_DECISIONS.md#adr-076). فقط منطقِ خالصِ سند؛ دیتابیس، مجوز و تصویر روی
 * استکِ زنده در `scripts/boards-copy-gauge.ts` سنجیده می‌شوند.
 */
const FILE_A = "11111111-1111-4111-8111-111111111111";
const FILE_B = "22222222-2222-4222-8222-222222222222";
const NEW_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function shape(id: string, over: Record<string, unknown> = {}): HbElement {
  return {
    id,
    type: "rectangle",
    x: 10,
    y: 20,
    width: 100,
    height: 80,
    angle: 0,
    index: "a1",
    frameId: null,
    groupIds: [],
    locked: false,
    strokeColor: "#1e1e1e",
    backgroundColor: "#FFF9B1",
    fillStyle: "solid",
    strokeWidth: 1,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    roundness: null,
    seed: 1,
    version: 3,
    versionNonce: 9,
    updated: 0,
    isDeleted: false,
    boundElements: null,
    link: null,
    customData: {
      hb: { schema: 1, kind: "shape", createdBy: "u1", lastEditedBy: "u1", createdAt: 0 },
    },
    ...over,
  } as HbElement;
}

function text(id: string, value: string, over: Record<string, unknown> = {}): HbElement {
  return shape(id, {
    type: "text",
    containerId: null,
    text: value,
    originalText: value,
    fontSize: 20,
    fontFamily: 1,
    textAlign: "right",
    verticalAlign: "top",
    lineHeight: 1.6,
    direction: "rtl",
    autoResize: true,
    customData: {
      hb: { schema: 1, kind: "text", createdBy: "u1", lastEditedBy: "u1", createdAt: 0 },
    },
    ...over,
  });
}

function image(id: string, fileId: string, over: Record<string, unknown> = {}): HbElement {
  return shape(id, {
    type: "image",
    fileId,
    scale: [1, 1],
    status: "saved",
    crop: null,
    customData: {
      hb: { schema: 1, kind: "image", createdBy: "u1", lastEditedBy: "u1", createdAt: 0 },
    },
    ...over,
  });
}

const asset = (fileId: string) => ({
  fileId,
  bucket: "assets",
  key: `team/board/${fileId}.png`,
  mime: "image/png",
  width: 10,
  height: 10,
  sizeBytes: 100,
  sha256: null,
  uploadedBy: "u1",
  createdAt: 0,
});

function board(elements: HbElement[]): Y.Doc {
  const doc = createBoardDoc();
  const roots = boardRoots(doc);
  doc.transact(() => {
    for (const element of elements) writeElement(roots.elements, element);
  });
  return doc;
}

const open = (bytes: Uint8Array): Y.Doc => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, bytes);
  return doc;
};
const holds = (bytes: Uint8Array, needle: string): boolean =>
  Buffer.from(bytes).includes(Buffer.from(needle, "utf8"));

describe("cleanBoardDoc — کپیِ تمیز", () => {
  it("همان عنصرهای دیدنی، بی‌تغییر و با نسخه‌ی schema", () => {
    const elements = [shape("a"), text("b", "سلام"), shape("c", { index: "a2" })];
    const copy = open(cleanBoardDoc(board(elements), new Map()));
    expect(readDocument(copy).elements).toEqual(readDocument(board(elements)).elements);
    expect(getSchemaVersion(copy)).toBe(SCHEMA_VERSION);
  });

  it("★★ متنِ حذف‌شده و متنِ بازنویسی‌شده در بایت‌های کپی نیست", () => {
    const source = board([
      text("gone", "رازِ حذف‌شده"),
      text("edited", "رازِ بازنویسی‌شده"),
      shape("keep"),
    ]);
    source.transact(() => {
      const { elements } = boardRoots(source);
      writeElement(elements, text("gone", "رازِ حذف‌شده", { isDeleted: true }));
      writeElement(elements, text("edited", "متنِ نهایی"));
    });
    // کنترلِ مثبت: رونوشتِ مستقیم متنِ حذف‌شده را دارد، پس جست‌وجو کور نیست.
    expect(holds(Y.encodeStateAsUpdate(source), "رازِ حذف‌شده")).toBe(true);

    const bytes = cleanBoardDoc(source, new Map());
    expect(holds(bytes, "رازِ حذف‌شده")).toBe(false);
    expect(holds(bytes, "رازِ بازنویسی‌شده")).toBe(false);
    expect(readDocument(open(bytes)).elements.map((e) => e.id)).toEqual(["edited", "keep"]);
  });

  it("تصویر به فایلِ نو وصل می‌شود و متادیتایش کلیدِ ردیفِ نو را می‌گیرد", () => {
    const source = board([image("i1", FILE_A)]);
    source.transact(() => writeAsset(boardRoots(source).assets, asset(FILE_A)));
    const copy = readDocument(
      open(
        cleanBoardDoc(
          source,
          new Map([[FILE_A, { fileId: NEW_A, bucket: "b2", key: "from-the-row.png" }]]),
        ),
      ),
    );
    expect(copy.elements.map((e) => (e as { fileId?: string }).fileId)).toEqual([NEW_A]);
    expect(copy.assets).toEqual([
      { ...asset(FILE_A), fileId: NEW_A, bucket: "b2", key: "from-the-row.png" },
    ]);
  });

  it("★ فایلی که مالِ این بورد نیست دست نمی‌خورد (شناسه‌ی داخلِ سند را کاربر می‌نویسد)", () => {
    const source = board([image("i1", FILE_B)]);
    source.transact(() => writeAsset(boardRoots(source).assets, asset(FILE_B)));
    const copy = readDocument(open(cleanBoardDoc(source, new Map())));
    expect(copy.elements.map((e) => (e as { fileId?: string }).fileId)).toEqual([FILE_B]);
    expect(copy.assets).toEqual([asset(FILE_B)]);
  });

  it("تصویرِ حذف‌شده نه فهرست می‌شود نه متادیتایش می‌آید", () => {
    const source = board([image("i1", FILE_A), image("i2", FILE_B, { isDeleted: true })]);
    source.transact(() => {
      writeAsset(boardRoots(source).assets, asset(FILE_A));
      writeAsset(boardRoots(source).assets, asset(FILE_B));
    });
    expect(visibleFileIds(source)).toEqual([FILE_A]);
    const copy = readDocument(open(cleanBoardDoc(source, new Map())));
    expect(copy.assets.map((a) => a.fileId)).toEqual([FILE_A]);
  });

  it("تنظیمِ مشترکِ بورد می‌آید، سنجاقِ کامنت نه (متنش در بوردِ مبدأ است)", () => {
    const source = board([shape("a")]);
    source.transact(() => {
      writeAppState(boardRoots(source).appState, { viewBackgroundColor: "#ffeecc" });
      writeCommentPin(boardRoots(source).commentPins, "t1", { x: 1, y: 2, resolved: false });
    });
    const copy = open(cleanBoardDoc(source, new Map()));
    expect(readDocument(copy).appState.viewBackgroundColor).toBe("#ffeecc");
    expect(readCommentPins(boardRoots(copy).commentPins)).toEqual([]);
  });

  it("عنصرِ نامعتبر (که realtime هم نشانش نمی‌دهد) کپی نمی‌شود", () => {
    const source = board([shape("ok"), shape("bad", { width: "پهن" })]);
    const copy = readDocument(open(cleanBoardDoc(source, new Map())));
    expect(copy.elements.map((e) => e.id)).toEqual(["ok"]);
  });

  it("بوردِ خالی ⇒ سندِ خالی، بدونِ خطا", () => {
    expect(readDocument(open(cleanBoardDoc(openBoardDoc([]), new Map()))).elements).toEqual([]);
  });
});

describe("openBoardDoc — بارگذاری", () => {
  it("snapshot و updateهای بعدش یک سند می‌شوند", () => {
    const source = board([shape("a")]);
    const snapshot = Y.encodeStateAsUpdate(source);
    const before = Y.encodeStateVector(source);
    source.transact(() => writeElement(boardRoots(source).elements, shape("b", { index: "a2" })));
    const doc = openBoardDoc([snapshot, Y.encodeStateAsUpdate(source, before)]);
    expect(readDocument(doc).elements.map((e) => e.id)).toEqual(["a", "b"]);
  });

  it("★★ شکافِ علّی ⇒ خطای صریح، نه کپیِ بی‌صدا ناقص", () => {
    const source = board([shape("a")]);
    const before = Y.encodeStateVector(source);
    source.transact(() => writeElement(boardRoots(source).elements, shape("b")));
    const tailOnly = Y.encodeStateAsUpdate(source, before);
    expect(() => openBoardDoc([tailOnly])).toThrow(IncompleteBoardDocError);
  });
});
