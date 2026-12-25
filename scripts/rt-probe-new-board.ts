import { snapshotKey } from "@hamboom/realtime";
import {
  boardRoots,
  createBoardDoc,
  readDocument,
  writeAppState,
  writeAsset,
  writeElement,
} from "@hamboom/ydoc-schema";
import * as Y from "yjs";

import {
  closeInfra,
  connectClient,
  createReporter,
  killNode,
  openInfra,
  reaches,
  sameBoard,
  startNode,
  sticky,
  visible,
} from "./rt-probe-kit.ts";
import { seedBoardMember, seedToken, type SeededBoard } from "./rt-seed.ts";

/**
 * ★★ M7 گام ۲٫۴ — «بوردِ نو از یک سند»: بایت‌ها کجا نوشته شوند، و چه بایتی؟ (ورودیِ فازِ ۴)
 *
 * ۱. **چه بایتی:** رونوشتِ مستقیم (`encodeStateAsUpdate`)، ادغامِ لاگ (`mergeUpdates`) و بازسازیِ تمیز، با این
 *    سوال که متنِ **حذف‌شده‌ی** بوردِ مبدأ داخلِ بوردِ نو می‌رود یا نه.
 * ۲. **کجا:** یک ردیفِ `board_updates` با `seq=1`، یا شیء در باکت به‌اضافه‌ی ردیفِ `board_snapshots`. هر دو از
 *    بارگذاریِ واقعی، ویرایشِ بعدی، اولین فشرده‌سازی و ری‌استارت رد می‌شوند.
 *
 * `rebuild` اینجا نمونه‌ی اندازه‌گیری است، نه پیاده‌سازی.
 *
 * اجرا: `pnpm db:up && pnpm db:migrate`، بعد `pnpm rt:probe-new-board` (یا با تعدادِ عنصر: `… 500`)
 */
const PORT = 15_395;
const EVERY_UPDATES = 3;
const COUNT = Number(process.argv[2]) || 5_000;
const { check, finish } = createReporter();
const infra = openInfra();
const { pool, snapshots } = infra;
const seeds: SeededBoard[] = [];
const ms = (from: number): string => `${(performance.now() - from).toFixed(0)}ms`;
const mb = (bytes: number): string => `${(bytes / 1024 / 1024).toFixed(2)}MB`;

const SOFT_DELETED = "متنِ محرمانه‌ی عنصرِ حذف‌شده";
const OVERWRITTEN = "متنِ محرمانه‌ی بازنویسی‌شده";
const OLD_FILE = "file_source";
const NEW_FILE = "file_copy";

/** بوردِ مبدأ با تاریخچه: یک‌پنجم حذفِ نرم، یک متنِ بازنویسی‌شده، یک تصویر. لاگِ updateهایش هم برمی‌گردد. */
function sourceBoard(): { doc: Y.Doc; log: Uint8Array[] } {
  const log: Uint8Array[] = [];
  const doc = createBoardDoc();
  log.push(Y.encodeStateAsUpdate(doc));
  doc.on("update", (update: Uint8Array) => log.push(update));
  const { elements, assets } = boardRoots(doc);
  doc.transact(() => {
    for (let i = 0; i < COUNT; i++) writeElement(elements, sticky(`stk_${i}`, i));
    writeElement(elements, sticky("gone", 1, SOFT_DELETED));
    writeElement(elements, sticky("edited", 1, OVERWRITTEN));
    writeElement(elements, {
      ...(sticky("img", 1) as Record<string, unknown>),
      type: "image",
      fileId: OLD_FILE,
      scale: [1, 1],
      status: "saved",
      crop: null,
    } as never);
    writeAsset(assets, {
      fileId: OLD_FILE,
      bucket: "assets",
      key: "team/board/x.png",
      mime: "image/png",
      width: 10,
      height: 10,
      sizeBytes: 100,
      sha256: null,
      uploadedBy: "u",
      createdAt: 0,
    });
  });
  doc.transact(() => {
    elements.get("gone")?.set("isDeleted", true);
    writeElement(elements, sticky("edited", 1, "متنِ نهایی"));
    for (let i = 0; i < COUNT / 5; i++) elements.get(`stk_${i}`)?.set("isDeleted", true);
  });
  return { doc, log };
}

/** سندِ نو با همان محتوای دیدنی؛ `fileId`ها عوض می‌شوند (M7-D7). */
function rebuild(source: Y.Doc): Uint8Array {
  const { elements, assets, appState } = readDocument(source);
  const copy = createBoardDoc();
  const roots = boardRoots(copy);
  copy.transact(() => {
    for (const element of elements) {
      if (element.isDeleted) continue;
      writeElement(
        roots.elements,
        "fileId" in element ? ({ ...element, fileId: NEW_FILE } as never) : element,
      );
    }
    for (const asset of assets) writeAsset(roots.assets, { ...asset, fileId: NEW_FILE });
    writeAppState(roots.appState, appState);
  });
  const bytes = Y.encodeStateAsUpdate(copy);
  copy.destroy();
  return bytes;
}

function open(bytes: Uint8Array): Y.Doc {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, bytes);
  return doc;
}

type Placement = "row" | "snapshot";

async function place(boardId: string, bytes: Uint8Array, how: Placement): Promise<void> {
  if (how === "row") {
    await pool.query(
      "INSERT INTO board_updates (board_id, seq, payload, byte_size) VALUES ($1, 1, $2, $3)",
      [boardId, Buffer.from(bytes), bytes.byteLength],
    );
    return;
  }
  const key = snapshotKey(boardId, 1);
  await snapshots.putObject(key, bytes, { contentType: "application/octet-stream" });
  await pool.query(
    `INSERT INTO board_snapshots (id, board_id, seq_upto, storage_key, state_vector, byte_size, element_count)
     VALUES (gen_random_uuid(), $1, 1, $2, $3, $4, $5)`,
    [
      boardId,
      key,
      Buffer.from(Y.encodeStateVectorFromUpdate(bytes)),
      bytes.byteLength,
      boardRoots(open(bytes)).elements.size,
    ],
  );
}

async function lifecycle(how: Placement, bytes: Uint8Array): Promise<void> {
  process.stdout.write(
    `\n── ${how === "row" ? "ردیفِ board_updates با seq=1" : "snapshotِ آماده"} ──\n`,
  );
  const expected = visible(open(bytes));
  const seed = await seedBoardMember(pool, "editor");
  seeds.push(seed);
  const { boardId, userId } = seed;
  const token = (): Promise<string> => seedToken(userId, boardId, "editor");

  const writing = performance.now();
  await place(boardId, bytes, how);
  const written = ms(writing);

  let node = await startNode(PORT, EVERY_UPDATES);
  const opening = performance.now();
  const tab = await connectClient(PORT, boardId, await token(), new Y.Doc());
  const arrived = await reaches(() => boardRoots(tab.doc).elements.size === expected.size, 5_000);
  const opened = ms(opening);
  check(
    "بارِ اول کاملِ محتوا را می‌دهد",
    arrived && sameBoard(visible(tab.doc), expected),
    `${visible(tab.doc).size} عنصر · نوشتن ${written} · بازشدن ${opened}`,
  );

  for (let i = 0; i < EVERY_UPDATES + 1; i++) {
    const before = tab.seq();
    boardRoots(tab.doc)
      .elements.get("edited")
      ?.set("x", 100 + i);
    await reaches(() => tab.seq() > before);
    if (i === 0) check("ویرایشِ اول seq=2 می‌گیرد", tab.seq() === 2, `seq=${tab.seq()}`);
  }
  const edited = visible(tab.doc);

  let compacted: { seq_upto: string; element_count: number } | undefined;
  let rows = -1;
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline && Number(compacted?.seq_upto ?? 0) < 2) {
    await new Promise((r) => setTimeout(r, 50));
    compacted = (
      await pool.query<{ seq_upto: string; element_count: number }>(
        "SELECT seq_upto, element_count FROM board_snapshots WHERE board_id = $1 ORDER BY seq_upto DESC LIMIT 1",
        [boardId],
      )
    ).rows[0];
  }
  await new Promise((r) => setTimeout(r, 300));
  rows = Number(
    (await pool.query("SELECT count(*) AS n FROM board_updates WHERE board_id = $1", [boardId]))
      .rows[0]?.n,
  );
  check(
    "اولین فشرده‌سازی کامل انجام می‌شود",
    Number(compacted?.seq_upto ?? 0) >= 2 && compacted?.element_count === expected.size && rows < 4,
    `تا seq=${compacted?.seq_upto ?? "—"} · ${compacted?.element_count ?? 0} عنصر · ${rows} ردیفِ مانده`,
  );

  await tab.close();
  await killNode(node);
  node = await startNode(PORT, EVERY_UPDATES);
  const fresh = await connectClient(PORT, boardId, await token(), new Y.Doc());
  await reaches(() => sameBoard(visible(fresh.doc), edited), 3_000);
  check(
    "بعد از ری‌استارت همان بورد برمی‌گردد",
    sameBoard(visible(fresh.doc), edited),
    `${visible(fresh.doc).size} عنصر`,
  );
  await fresh.close();
  await killNode(node);
}

try {
  const source = sourceBoard();
  const wanted = visible(source.doc);
  const holds = (bytes: Uint8Array, text: string): boolean => Buffer.from(bytes).includes(text);

  process.stdout.write(`── چه بایتی؟ (${wanted.size} عنصرِ دیدنی) ──\n`);
  let started = performance.now();
  const direct = Y.encodeStateAsUpdate(source.doc);
  const directMs = ms(started);
  started = performance.now();
  const merged = Y.mergeUpdates(source.log);
  const mergedMs = ms(started);
  const loaded = open(direct);
  const heap = process.memoryUsage().heapUsed;
  started = performance.now();
  const clean = rebuild(loaded);
  const cleanMs = ms(started);
  const heapGrowth = process.memoryUsage().heapUsed - heap;

  check(
    "رونوشتِ مستقیم متنِ عنصرِ حذف‌شده را با خود می‌بَرد",
    holds(direct, SOFT_DELETED) && !holds(direct, OVERWRITTEN),
    `${mb(direct.byteLength)} · ${directMs}`,
  );
  check(
    "ادغامِ لاگ متنِ بازنویسی‌شده را هم می‌بَرد",
    holds(merged, SOFT_DELETED) && holds(merged, OVERWRITTEN),
    `${mb(merged.byteLength)} · ${mergedMs}`,
  );
  check(
    "بازسازیِ تمیز هیچ‌کدام را نمی‌بَرد",
    !holds(clean, SOFT_DELETED) && !holds(clean, OVERWRITTEN),
    `${mb(clean.byteLength)} · ${cleanMs} · حدودِ ${mb(Math.max(heapGrowth, 0))} حافظه`,
  );
  const copy = visible(open(clean));
  const image = JSON.parse(copy.get("img") ?? "{}") as { fileId?: string };
  wanted.delete("img");
  copy.delete("img");
  check(
    "محتوای دیدنی یکی است و فقط fileId عوض شده",
    sameBoard(copy, wanted) && image.fileId === NEW_FILE && !holds(clean, OLD_FILE),
    `${copy.size + 1} عنصر`,
  );

  await lifecycle("row", clean);
  await lifecycle("snapshot", clean);
} finally {
  await closeInfra(infra, seeds);
}
finish("سنجه‌ی «بوردِ نو از سند»");
