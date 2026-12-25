import { snapshotKey } from "@hamboom/realtime";
import { boardRoots, createBoardDoc, readElement, writeElement } from "@hamboom/ydoc-schema";
import * as Y from "yjs";

import {
  closeInfra,
  connectClient,
  createReporter,
  killNode,
  openInfra,
  reaches,
  sameBoard,
  settle,
  startNode,
  sticky,
  visible,
} from "./rt-probe-kit.ts";
import { seedBoardMember, seedToken, type SeededBoard } from "./rt-seed.ts";

/**
 * ★★ M7 گام ۲٫۳ — بازگردانیِ یک نسخه، دو راه زیرِ **تبِ باز** (M7-D4، ADR-073).
 *
 * ۱. **تعویضِ snapshot:** بایتِ نسخه جای snapshot می‌نشیند و لاگِ update پاک می‌شود، با سرورِ خاموش (بهترین
 *    حالتِ ممکنش). بعد تبی که از قبل باز بوده وصل می‌شود.
 * ۲. **ویرایشِ معمولی:** محتوای نسخه روی سندِ زنده نوشته می‌شود.
 *
 * «ویرایش» اینجا نمونه‌ی اندازه‌گیری است، نه پیاده‌سازی؛ پیاده‌سازی کارِ فازِ ۵ است.
 *
 * اجرا: `pnpm db:up && pnpm db:migrate`، بعد `pnpm rt:probe-restore`
 */
const PORT = 15_394;
const RESTORE = "probe:restore";
const { check, finish } = createReporter();
const infra = openInfra();
const { pool, snapshots } = infra;
const seeds: SeededBoard[] = [];

async function newBoard(): Promise<{ boardId: string; token: () => Promise<string> }> {
  const seed = await seedBoardMember(pool, "editor");
  seeds.push(seed);
  return {
    boardId: seed.boardId,
    token: () => seedToken(seed.userId, seed.boardId, "editor"),
  };
}

const id = (i: number): string => `stk_${String(i).padStart(5, "0")}`;

function write(doc: Y.Doc, change: (elements: Y.Map<Y.Map<unknown>>) => void): void {
  doc.transact(() => change(boardRoots(doc).elements), "user");
}

/** بعد از نسخه: یک‌چهارم حذفِ نرم، یک‌چهارم ویرایش، و به همان اندازه عنصرِ نو. */
function moveOn(doc: Y.Doc, count: number): void {
  const quarter = Math.floor(count / 4);
  write(doc, (elements) => {
    for (let i = 0; i < quarter; i++) elements.get(id(i))?.set("isDeleted", true);
    for (let i = quarter; i < quarter * 2; i++) elements.get(id(i))?.set("x", 9_999);
    for (let i = 0; i < quarter; i++) writeElement(elements, sticky(`new_${id(i)}`, i));
  });
}

/** نامزدِ بازگردانی: عنصرِ بیرون از نسخه حذفِ نرم می‌شود، بقیه افتراقی نوشته می‌شوند. */
function restoreByEdit(doc: Y.Doc, versionBytes: Uint8Array): void {
  const version = new Y.Doc();
  Y.applyUpdate(version, versionBytes);
  const wanted = boardRoots(version).elements;
  doc.transact(() => {
    const live = boardRoots(doc).elements;
    for (const [key, map] of live) if (!wanted.has(key)) map.set("isDeleted", true);
    for (const map of wanted.values()) writeElement(live, readElement(map));
  }, RESTORE);
  version.destroy();
}

async function bySwap(): Promise<void> {
  process.stdout.write("\n── راهِ ۱: تعویضِ snapshot، ۲۰ عنصر ──\n");
  const { boardId, token } = await newBoard();
  let node = await startNode(PORT, 100_000);
  const tab = await connectClient(PORT, boardId, await token(), createBoardDoc());
  write(tab.doc, (elements) => {
    for (let i = 0; i < 20; i++) writeElement(elements, sticky(id(i), i));
  });
  await settle();
  const versionBytes = Y.encodeStateAsUpdate(tab.doc);
  const version = visible(tab.doc);
  moveOn(tab.doc, 20);
  await settle();
  const latest = visible(tab.doc);
  const seq = tab.seq();
  await tab.close();
  await killNode(node);

  const key = snapshotKey(boardId, seq);
  await snapshots.putObject(key, versionBytes, { contentType: "application/octet-stream" });
  await pool.query("DELETE FROM board_updates WHERE board_id = $1", [boardId]);
  await pool.query("DELETE FROM board_snapshots WHERE board_id = $1", [boardId]);
  await pool.query(
    `INSERT INTO board_snapshots (id, board_id, seq_upto, storage_key, state_vector, byte_size, element_count)
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6)`,
    [
      boardId,
      seq,
      key,
      Buffer.from(Y.encodeStateVectorFromUpdate(versionBytes)),
      versionBytes.byteLength,
      20,
    ],
  );

  node = await startNode(PORT, 100_000);
  const fresh = await connectClient(PORT, boardId, await token(), new Y.Doc());
  await settle();
  check(
    "کنترل: خودِ تعویض درست انجام شده (کاربرِ تازه نسخه را می‌بیند)",
    sameBoard(visible(fresh.doc), version),
    `${visible(fresh.doc).size} عنصر`,
  );

  // همان تبی که از قبل باز بود؛ سندش هنوز در حافظه است و خودش وصل می‌شود.
  const returning = await connectClient(PORT, boardId, await token(), tab.doc);
  await settle(500);
  const after = visible(fresh.doc);
  check(
    "با وصل‌شدنِ یک تبِ باز، بازگردانی برای همه پس گرفته می‌شود",
    sameBoard(after, latest) && !sameBoard(after, version),
    `${version.size} ⇒ ${after.size} عنصر، عینِ وضعیتِ پیش از بازگردانی`,
  );
  await fresh.close();
  await returning.close();
  await killNode(node);
}

async function byEdit(count: number): Promise<void> {
  process.stdout.write(`\n── راهِ ۲: ویرایشِ معمولی، ${count} عنصر ──\n`);
  const { boardId, token } = await newBoard();
  let node = await startNode(PORT, 100_000);
  const a = await connectClient(PORT, boardId, await token(), createBoardDoc());
  const b = await connectClient(PORT, boardId, await token(), new Y.Doc());
  write(a.doc, (elements) => {
    for (let i = 0; i < count; i++) writeElement(elements, sticky(id(i), i));
  });
  await reaches(() => boardRoots(b.doc).elements.size === count);
  const versionBytes = Y.encodeStateAsUpdate(a.doc);
  const version = visible(a.doc);
  moveOn(a.doc, count);
  const latest = visible(a.doc);
  check(
    "کنترل: پیش از بازگردانی هر دو تب روی وضعیتِ تازه‌اند، نه روی نسخه",
    (await reaches(() => sameBoard(visible(b.doc), latest))) && !sameBoard(latest, version),
    `${latest.size} عنصر`,
  );

  const undo = new Y.UndoManager(boardRoots(a.doc).elements, {
    trackedOrigins: new Set([RESTORE]),
  });
  await settle(); // «ذخیره شد»ِ ویرایش‌های قبلی نباید به حسابِ بازگردانی نوشته شود
  const docBefore = Y.encodeStateAsUpdate(a.doc).byteLength;
  const sentBefore = a.sentBytes();
  const seqBefore = a.seq();
  const started = performance.now();
  restoreByEdit(a.doc, versionBytes);
  const editMs = performance.now() - started;
  const saved = await reaches(() => a.seq() > seqBefore);
  const savedMs = performance.now() - started;
  const converged = await reaches(() => sameBoard(visible(b.doc), version));
  process.stdout.write(
    `  نوشتن ${editMs.toFixed(0)}ms · تا «ذخیره شد» ${savedMs.toFixed(0)}ms · روی سیم ${((a.sentBytes() - sentBefore) / 1024).toFixed(1)}KB · ردیفِ لاگ ${a.seq() - seqBefore} · رشدِ سند ${((Y.encodeStateAsUpdate(a.doc).byteLength - docBefore) / 1024).toFixed(1)}KB از ${(docBefore / 1024).toFixed(0)}KB\n`,
  );
  check(
    "هر دو تبِ باز همان نسخه را می‌بینند",
    saved && converged && sameBoard(visible(a.doc), version),
    `${version.size} عنصر`,
  );

  undo.undo();
  const undone = await reaches(() => sameBoard(visible(b.doc), latest));
  check(
    "یک undo کلِ بازگردانی را برمی‌گرداند",
    undone && sameBoard(visible(a.doc), latest),
    "در هر دو تب",
  );
  undo.redo();
  await reaches(() => sameBoard(visible(b.doc), version));

  await a.close();
  await b.close();
  await killNode(node);
  node = await startNode(PORT, 100_000);
  const back = await connectClient(PORT, boardId, await token(), a.doc);
  const fresh = await connectClient(PORT, boardId, await token(), new Y.Doc());
  await settle(500);
  check(
    "بعد از ری‌استارتِ سرور و برگشتنِ همان تبِ باز، نسخه سرِ جایش است",
    sameBoard(visible(fresh.doc), version),
    `${visible(fresh.doc).size} عنصر`,
  );
  await back.close();
  await fresh.close();
  await killNode(node);
}

/** تبِ آفلاین وسطِ بازگردانی چیزی می‌سازد و بعد وصل می‌شود؛ هیچ‌کدام نباید گم شود. */
async function offlineEditSurvives(): Promise<void> {
  process.stdout.write("\n── ویرایشِ آفلاینِ هم‌زمان با بازگردانی ──\n");
  const { boardId, token } = await newBoard();
  const node = await startNode(PORT, 100_000);
  const a = await connectClient(PORT, boardId, await token(), createBoardDoc());
  const offline = await connectClient(PORT, boardId, await token(), new Y.Doc());
  write(a.doc, (elements) => {
    for (let i = 0; i < 20; i++) writeElement(elements, sticky(id(i), i));
  });
  await settle();
  const versionBytes = Y.encodeStateAsUpdate(a.doc);
  moveOn(a.doc, 20);
  await settle();
  await offline.close();
  write(offline.doc, (elements) => writeElement(elements, sticky("made_offline", 1)));
  restoreByEdit(a.doc, versionBytes);
  await settle();
  const again = await connectClient(PORT, boardId, await token(), offline.doc);
  await settle(500);
  const [mine, theirs] = [visible(a.doc), visible(again.doc)];
  check("هر دو تب به یک بورد می‌رسند", sameBoard(mine, theirs), `${mine.size} عنصر`);
  check(
    "عنصرِ ساخته‌شده در آفلاین گم نمی‌شود",
    mine.has("made_offline") && mine.size === 21,
    "نسخه (۲۰) به‌اضافه‌ی همان یکی",
  );
  await a.close();
  await again.close();
  await killNode(node);
}

// تعدادِ عنصر از خطِ فرمان عوض می‌شود: `pnpm rt:probe-restore 500`
const sizes = process.argv.slice(2).map(Number).filter(Boolean);
try {
  await bySwap();
  for (const count of sizes.length > 0 ? sizes : [500, 5_000]) await byEdit(count);
  await offlineEditSurvives();
} finally {
  await closeInfra(infra, seeds);
}
finish("سنجه‌ی بازگردانی");
