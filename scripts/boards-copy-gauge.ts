/**
 * ★★★ سنجه‌ی «بوردِ نو از یک بوردِ موجود» — M7 گامِ ۴٫۲ و ۴٫۳، [ADR-076](../ARCHITECTURE_DECISIONS.md#adr-076).
 *
 * ```bash
 * pnpm boards:copy        # Postgres، Redis و MinIO باید بالا باشند (pnpm db:up && pnpm db:migrate)
 * ```
 *
 * `buildApp()`ِ واقعی روی دیتابیس و انبارِ زنده، و یک نودِ realtimeِ واقعی برای «دو بورد واقعاً مستقل‌اند». چیزهایی که تستِ واحد
 * نمی‌بیند این‌جاست: دسترسیِ تصویر، بوردِ خصوصی، سقفِ پلن، شکستِ وسطِ تراکنش، و مسابقه با فشرده‌سازی.
 */
import { randomUUID } from "node:crypto";

import { snapshotKey } from "@hamboom/realtime";
import { boardRoots, createBoardDoc, writeAsset, writeElement } from "@hamboom/ydoc-schema";
import * as Y from "yjs";

import { readTemplateFiles } from "../apps/api/src/services/template-files.ts";
import { imageElement as image, openBoardGauge } from "./board-gauge-kit.ts";
import {
  canonicalJson,
  connectClient,
  createReporter,
  killNode,
  reaches,
  sameBoard,
  startNode,
  sticky,
  visible,
} from "./rt-probe-kit.ts";
import { TEMPLATE_DOC_PREFIX } from "./blob-catalog.ts";
import { seedToken } from "./rt-seed.ts";
import { publishTemplate } from "./templates-publish-core.ts";

const PORT = 15_396;
const SECRET_TEXT = "متنِ محرمانه‌ی عنصرِ حذف‌شده";
const { check, finish } = createReporter();
const gauge = await openBoardGauge();
const { pool, snapshots, faults, user, team, board, file, call, content } = gauge;
const templates: string[] = [];

/** ردیفِ قالب؛ با `bytes = null` ردیف هست ولی شیءِ انبارش نیست. */
async function template(
  title: string,
  bytes: Uint8Array | null,
  { isPublic = true, deleted = false }: { isPublic?: boolean; deleted?: boolean },
): Promise<string> {
  const id = randomUUID();
  const key = `${TEMPLATE_DOC_PREFIX}probe-${id}/x.ybin`;
  if (bytes !== null) {
    await snapshots.putObject(key, bytes);
    gauge.trackBlob(snapshots, key);
  }
  await pool.query(
    `INSERT INTO templates (id, slug, title, category, doc_storage_key, is_public, sort_order, deleted_at)
     VALUES ($1, $2, $3, 'other', $4, $5, 999, CASE WHEN $6 THEN now() END)`,
    [id, `probe-${id}`, title, key, isPublic, deleted],
  );
  templates.push(id);
  return id;
}

const boardsOf = async (teamId: string): Promise<number> =>
  (
    await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM boards WHERE team_id = $1", [
      teamId,
    ])
  ).rows[0]!.n;

const node = startNode(PORT, 10_000);
try {
  const owner = await user("صاحب");
  const copier = await user("کپی‌کننده");
  const mate = await user("هم‌تیمی");
  const outsider = await user("غریبه");
  const teamId = await team(owner.id, true);
  await pool.query("INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, 'member')", [
    teamId,
    mate.id,
  ]);

  // ── بوردِ مبدأ: خصوصی؛ نیمی در snapshot و نیمی در لاگ، با متنِ حذف‌شده و دو تصویر ──
  const source = await board(teamId, owner.id, "بوردِ مبدأ");
  await pool.query(
    "INSERT INTO board_members (board_id, user_id, role) VALUES ($1, $2, 'editor')",
    [source, copier.id],
  );
  const foreignTeam = await team(outsider.id, true);
  const foreignBoard = await board(foreignTeam, outsider.id, "بوردِ غریبه");
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const own = await file(teamId, source, owner.id, png);
  const foreign = await file(foreignTeam, foreignBoard, outsider.id, png);

  const doc = createBoardDoc();
  const { elements, assets: docAssets } = boardRoots(doc);
  doc.transact(() => {
    for (let i = 0; i < 40; i++) writeElement(elements, sticky(`stk_${i}`, i));
    writeElement(elements, sticky("gone", 1, SECRET_TEXT));
    writeElement(elements, image("img_own", own.id));
    // ★ شناسه‌ی فایلِ یک بوردِ دیگر، که کاربر می‌تواند خودش در سند بنویسد.
    writeElement(elements, image("img_foreign", foreign.id));
    writeAsset(docAssets, {
      fileId: own.id,
      bucket: "whatever-the-client-wrote",
      key: "whatever",
      mime: "image/png",
      width: 10,
      height: 10,
      sizeBytes: png.byteLength,
      sha256: null,
      uploadedBy: owner.id,
      createdAt: 0,
    });
  });
  const snapBytes = Y.encodeStateAsUpdate(doc);
  const snapKey = snapshotKey(source, 5);
  await snapshots.putObject(snapKey, snapBytes);
  gauge.trackBlob(snapshots, snapKey);
  await pool.query(
    `INSERT INTO board_snapshots (id, board_id, seq_upto, storage_key, state_vector, byte_size, element_count)
     VALUES ($1, $2, 5, $3, $4, $5, 43)`,
    [randomUUID(), source, snapKey, Buffer.from(Y.encodeStateVector(doc)), snapBytes.byteLength],
  );
  const beforeTail = Y.encodeStateVector(doc);
  doc.transact(() => {
    elements.get("gone")?.set("isDeleted", true);
    writeElement(elements, sticky("tail", 99, "بعد از snapshot"));
  });
  const tail = Buffer.from(Y.encodeStateAsUpdate(doc, beforeTail));
  await pool.query(
    "INSERT INTO board_updates (board_id, seq, payload, byte_size) VALUES ($1, 6, $2, $3)",
    [source, tail, tail.byteLength],
  );

  // ── ۱) محتوا ────────────────────────────────────────────────────────
  const res = await call("POST", `/boards/${source}/duplicate`, copier.auth);
  const dup = res.json<{ id: string; title: string; accessMode: string; myRole: string }>();
  const copied = await content(dup.id ?? randomUUID());
  const newFile = (
    await pool.query<{ id: string; storage_key: string; team_id: string }>(
      "SELECT id, storage_key, team_id FROM files WHERE board_id = $1",
      [dup.id ?? randomUUID()],
    )
  ).rows;
  const expected = visible(doc);
  const got = visible(copied.doc);
  // شناسه‌ی تصویر در کپی **باید** عوض شده باشد؛ برای مقایسه‌ی بقیه‌ی محتوا برگردانده می‌شود.
  const withOwnImage = (copy: Map<string, string>, fileId: string | undefined) =>
    new Map([...copy].map(([id, json]) => [id, json.replace(fileId ?? "?", own.id)]));
  check(
    "تکثیر همان عنصرهای دیدنی را می‌آورد (snapshot + دنباله‌ی لاگ)",
    res.statusCode === 200 &&
      got.size === 43 &&
      sameBoard(withOwnImage(got, newFile[0]?.id), expected),
    `${res.statusCode} · ${got.size} عنصر از ${expected.size}`,
  );
  check(
    "★★ متنِ حذف‌شده‌ی بوردِ مبدأ در بایت‌های بوردِ نو نیست",
    snapBytes.byteLength > 0 &&
      Buffer.from(snapBytes).includes(SECRET_TEXT) &&
      copied.bytes.byteLength > 0 &&
      !copied.bytes.includes(SECRET_TEXT),
    `مبدأ دارد، کپی ${copied.bytes.includes(SECRET_TEXT) ? "هم دارد!" : "ندارد"}`,
  );

  // ── ۲) تصویر ────────────────────────────────────────────────────────
  check(
    "تصویرِ خودِ بورد ردیفِ نو می‌گیرد با همان بایت (بدونِ شیءِ تکراری در انبار)",
    newFile.length === 1 &&
      newFile[0]!.storage_key === own.key &&
      newFile[0]!.team_id === teamId &&
      newFile[0]!.id !== own.id,
    `${newFile.length} ردیف · کلید ${newFile[0]?.storage_key === own.key ? "همان" : "دیگر"}`,
  );
  check(
    "★★ برای فایلِ بوردِ دیگران ردیفی ساخته نمی‌شود (وگرنه کپی یعنی دزدیدنِ تصویر)",
    newFile.every((f) => f.storage_key !== foreign.key),
    `ردیف‌ها: ${newFile.map((f) => (f.storage_key === foreign.key ? "غریبه!" : "خودی")).join("، ") || "هیچ"}`,
  );
  check(
    "★ کپیِ بوردِ خصوصی خصوصی می‌مانَد؛ هم‌تیمی‌ای که مبدأ را نمی‌بیند کپی را هم نمی‌بیند",
    dup.accessMode === "private" &&
      dup.myRole === "owner" &&
      (await call("GET", `/boards/${dup.id}`, mate.auth)).statusCode === 403,
    `دسترسی ${dup.accessMode} · نقشِ سازنده ${dup.myRole}`,
  );
  await call("PUT", `/boards/${dup.id}/access`, copier.auth, { accessMode: "team" });
  const seesCopy = await call("GET", `/assets/${newFile[0]?.id ?? randomUUID()}`, mate.auth);
  const seesSource = await call("GET", `/assets/${own.id}`, mate.auth);
  const pixels =
    seesCopy.statusCode === 302 ? await fetch(String(seesCopy.headers.location)) : null;
  check(
    "★★ تصویرِ کپی برای کسی که مبدأ را نمی‌بیند باز می‌شود، با همان بایت‌ها",
    seesSource.statusCode === 403 &&
      pixels?.status === 200 &&
      Buffer.from(await pixels.arrayBuffer()).equals(Buffer.from(png)),
    `مبدأ ${seesSource.statusCode} · کپی ${seesCopy.statusCode} ⇒ ${String(pixels?.status ?? "—")}`,
  );

  // ── ۳) استقلال، روی نودِ واقعی ───────────────────────────────────────
  const child = await node;
  let sourceNow: ReturnType<typeof visible>;
  try {
    const a = await connectClient(
      PORT,
      source,
      await seedToken(owner.id, source, "owner"),
      new Y.Doc(),
    );
    const b = await connectClient(
      PORT,
      dup.id,
      await seedToken(copier.id, dup.id, "owner"),
      new Y.Doc(),
    );
    const loaded = visible(b.doc).size;
    const sourceBefore = visible(a.doc);
    b.doc.transact(() => {
      boardRoots(b.doc).elements.get("stk_1")?.set("isDeleted", true);
      writeElement(boardRoots(b.doc).elements, sticky("only_copy", 7, "فقط در کپی"));
    });
    const savedB = await reaches(() => b.seq() >= 2);
    a.doc.transact(() =>
      writeElement(boardRoots(a.doc).elements, sticky("only_source", 8, "فقط در مبدأ")),
    );
    const savedA = await reaches(() => a.seq() >= 7);
    sourceNow = visible(a.doc);
    const sourceAfter = new Map(sourceNow);
    sourceAfter.delete("only_source");
    check(
      "★★ دو بورد مستقل‌اند: هر کدام روی سرورِ واقعی ویرایش و ذخیره شد و دیگری تکان نخورد",
      loaded === 43 &&
        savedA &&
        savedB &&
        sameBoard(sourceAfter, sourceBefore) &&
        visible(b.doc).size === 43 &&
        !visible(b.doc).has("only_source"),
      `کپی با ${loaded} عنصر بالا آمد · ذخیره: مبدأ ${String(savedA)}، کپی ${String(savedB)}`,
    );
    await a.close();
    await b.close();
  } finally {
    await killNode(child);
  }

  // ── ۴) مرزها ────────────────────────────────────────────────────────
  const count = await boardsOf(teamId);
  for (const sql of ["INSERT INTO board_updates", "INSERT INTO files"]) {
    faults.failOn = sql;
    const broken = await call("POST", `/boards/${source}/duplicate`, owner.auth);
    faults.failOn = null;
    check(
      `شکستِ وسطِ تراکنش (${sql}) ⇒ هیچ بوردِ نیمه‌کاره‌ای نمی‌مانَد`,
      broken.statusCode === 500 && (await boardsOf(teamId)) === count,
      `${broken.statusCode} · بوردها ${count} ⇒ ${await boardsOf(teamId)}`,
    );
  }

  faults.missingReads = 1;
  faults.blobReads = 0;
  const raced = await call("POST", `/boards/${source}/duplicate`, owner.auth);
  const racedId = raced.json<{ id: string }>().id ?? randomUUID();
  const racedDoc = visible((await content(racedId)).doc);
  const racedFile = await pool.query<{ id: string }>("SELECT id FROM files WHERE board_id = $1", [
    racedId,
  ]);
  check(
    "★ فشرده‌سازی وسطِ خواندن snapshot را عوض کرد ⇒ دوباره می‌خوانَد و کپی کامل است",
    raced.statusCode === 200 &&
      faults.blobReads === 2 &&
      sameBoard(withOwnImage(racedDoc, racedFile.rows[0]?.id), sourceNow),
    `${raced.statusCode} · ${faults.blobReads} خواندن · ${racedDoc.size} عنصر از ${sourceNow.size}`,
  );

  faults.missingReads = 100;
  const n = await boardsOf(teamId);
  const lost = await call("POST", `/boards/${source}/duplicate`, owner.auth);
  faults.missingReads = 0;
  check(
    "★★ snapshotِ واقعاً گم‌شده ⇒ خطای صریح، نه بوردِ بی‌صدا ناقص",
    lost.statusCode === 500 && (await boardsOf(teamId)) === n,
    `${lost.statusCode} · بوردها ${n} ⇒ ${await boardsOf(teamId)}`,
  );

  const longTitle = "ب".repeat(200);
  const linked = await board(teamId, owner.id, longTitle, "link_edit");
  await pool.query("UPDATE boards SET link_token_hash = 'probe' WHERE id = $1", [linked]);
  const fromLinked = await call("POST", `/boards/${linked}/duplicate`, owner.auth);
  const linkedCopy = fromLinked.json<{ id: string; title: string; accessMode: string }>();
  const { rows: linkRows } = await pool.query<{ link_token_hash: string | null }>(
    "SELECT link_token_hash FROM boards WHERE id = $1",
    [linkedCopy.id ?? randomUUID()],
  );
  check(
    "عنوانِ ۲۰۰ نویسه‌ای جا می‌شود، بوردِ خالی کپی می‌شود، و لینکِ عمومی به کپی نمی‌رسد",
    fromLinked.statusCode === 200 &&
      linkedCopy.title.length === 200 &&
      linkedCopy.title.endsWith("(کپی)") &&
      linkedCopy.accessMode === "team" &&
      linkRows[0]?.link_token_hash === null,
    `${fromLinked.statusCode} · طولِ عنوان ${linkedCopy.title?.length ?? 0} · دسترسی ${linkedCopy.accessMode}`,
  );

  const viewer = await user("بیننده");
  await pool.query(
    "INSERT INTO board_members (board_id, user_id, role) VALUES ($1, $2, 'viewer')",
    [source, viewer.id],
  );
  const denied = await call("POST", `/boards/${source}/duplicate`, viewer.auth);
  check("بیننده نمی‌تواند تکثیر کند", denied.statusCode === 403, String(denied.statusCode));

  const freeTeam = await team(owner.id, false);
  const freeBoard = await board(freeTeam, owner.id, "پلنِ رایگان");
  await call("POST", `/boards/${freeBoard}/duplicate`, owner.auth);
  await call("POST", `/boards/${freeBoard}/duplicate`, owner.auth);
  const over = await call("POST", `/boards/${freeBoard}/duplicate`, owner.auth);
  check(
    "سقفِ پلن روی تکثیر هم هست (رایگان: ۳ بورد)",
    over.statusCode === 409 &&
      over.json<{ error: { code: string } }>().error.code === "QUOTA_EXCEEDED" &&
      (await boardsOf(freeTeam)) === 3,
    `${over.statusCode} · ${await boardsOf(freeTeam)} بورد`,
  );

  // ── ۵) هزینه ────────────────────────────────────────────────────────
  const big = await board(teamId, owner.id, "بوردِ بزرگ");
  const bigDoc = createBoardDoc();
  bigDoc.transact(() => {
    for (let i = 0; i < 5_000; i++) writeElement(boardRoots(bigDoc).elements, sticky(`b_${i}`, i));
  });
  const bigBytes = Buffer.from(Y.encodeStateAsUpdate(bigDoc));
  await pool.query(
    "INSERT INTO board_updates (board_id, seq, payload, byte_size) VALUES ($1, 1, $2, $3)",
    [big, bigBytes, bigBytes.byteLength],
  );
  const t0 = performance.now();
  const bigCopy = await call("POST", `/boards/${big}/duplicate`, owner.auth);
  const took = performance.now() - t0;
  const bigGot = visible((await content(bigCopy.json<{ id: string }>().id)).doc).size;
  check(
    "بوردِ ۵۰۰۰ عنصری در زیرِ ۳ ثانیه",
    bigCopy.statusCode === 200 && bigGot === 5_000 && took < 3_000,
    `${took.toFixed(0)}ms · ${(bigBytes.byteLength / 1024 / 1024).toFixed(2)}MB · ${bigGot} عنصر`,
  );

  await pool.query("UPDATE board_updates SET byte_size = 50000000 WHERE board_id = $1", [big]);
  const huge = await call("POST", `/boards/${big}/duplicate`, owner.auth);
  check(
    "بوردی که حافظه‌ی api را پُر می‌کند پیش از خواندن رد می‌شود",
    huge.statusCode === 409,
    `${huge.statusCode} · ${huge.json<{ error?: { message: string } }>().error?.message ?? ""}`,
  );

  // ── ۶) از قالب ──────────────────────────────────────────────────────
  const tplDoc = createBoardDoc();
  tplDoc.transact(() => {
    for (let i = 0; i < 5; i++) writeElement(boardRoots(tplDoc).elements, sticky(`tpl_${i}`, i));
    writeElement(boardRoots(tplDoc).elements, sticky("tpl_gone", 1, SECRET_TEXT));
  });
  tplDoc.transact(() => boardRoots(tplDoc).elements.get("tpl_gone")?.set("isDeleted", true));
  const tplBytes = Y.encodeStateAsUpdate(tplDoc);
  const [open, hidden, dead, broken] = await Promise.all([
    template("سنجه‌ی باز", tplBytes, {}),
    template("سنجه‌ی پنهان", tplBytes, { isPublic: false }),
    template("سنجه‌ی حذف‌شده", tplBytes, { deleted: true }),
    template("سنجه‌ی بی‌بلاب", null, {}),
  ]);

  const listed = await call("GET", "/templates", null);
  const listedIds =
    listed.statusCode === 200
      ? listed.json<{ templates: { id: string }[] }>().templates.map((t) => t.id)
      : [];
  check(
    "فهرستِ قالب بدونِ ورود باز است و پنهان و حذف‌شده را نشان نمی‌دهد",
    listedIds.includes(open) && !listedIds.includes(hidden) && !listedIds.includes(dead),
    `${listed.statusCode} · ${listedIds.length} قالب`,
  );

  const make = (templateId: string, extra: object = {}) =>
    call("POST", "/boards", outsider.auth, { teamId: foreignTeam, templateId, ...extra });
  const made = await make(open);
  const madeBoard = made.json<{ id: string; title: string; templateId: string | null }>();
  const madeContent = await content(madeBoard.id ?? randomUUID());
  check(
    "بوردِ ساخته‌شده از قالب همان عنصرها، همان عنوان و مرجعِ قالب را دارد",
    made.statusCode === 200 &&
      sameBoard(visible(madeContent.doc), visible(tplDoc)) &&
      madeBoard.title === "سنجه‌ی باز" &&
      madeBoard.templateId === open,
    `${made.statusCode} · ${visible(madeContent.doc).size} عنصر از ${visible(tplDoc).size} · «${madeBoard.title}»`,
  );
  check(
    "متنِ حذف‌شده‌ی قالب به بوردِ کاربر نمی‌رسد",
    madeContent.bytes.length > 0 && !madeContent.bytes.includes(SECRET_TEXT),
    `${madeContent.bytes.length} بایت`,
  );
  const titled = await make(open, { title: "عنوانِ خودم" });
  check(
    "عنوانی که کاربر می‌دهد بر عنوانِ قالب مقدم است",
    titled.json<{ title: string }>().title === "عنوانِ خودم",
    titled.json<{ title: string }>().title,
  );

  const beforeBad = await boardsOf(foreignTeam);
  const bad = await Promise.all([make(hidden), make(dead), make(randomUUID()), make(broken)]);
  check(
    "قالبِ پنهان، حذف‌شده، ناموجود و بی‌بلاب هیچ بوردی نمی‌سازد",
    bad.map((r) => r.statusCode).join() === "404,404,404,500" &&
      (await boardsOf(foreignTeam)) === beforeBad,
    `${bad.map((r) => r.statusCode).join(" · ")} · بوردها ${beforeBad} ⇒ ${await boardsOf(foreignTeam)}`,
  );
  const overQuota = await call("POST", "/boards", owner.auth, {
    teamId: freeTeam,
    templateId: open,
  });
  check(
    "سقفِ پلن روی ساخت از قالب هم هست",
    overQuota.statusCode === 409 && (await boardsOf(freeTeam)) === 3,
    `${overQuota.statusCode} · ${await boardsOf(freeTeam)} بورد`,
  );

  // ── ۷) قالب‌های واقعی، از فایل تا بوردِ کاربر ───────────────────────────────
  // همان انتشارِ `pnpm templates:publish`: روی ماشینی که منتشر شده‌اند بی‌اثر است.
  const files = readTemplateFiles();
  for (const f of files) await publishTemplate(pool, snapshots, f);
  const gallery = (await call("GET", "/templates", null)).json<{
    templates: { id: string; slug: string }[];
  }>().templates;
  const slugs = new Set(files.map((f) => f.slug));
  const shown = gallery.filter((t) => slugs.has(t.slug));
  check(
    "همه‌ی قالب‌های منتشرشده، به ترتیبِ خودشان، در فهرست‌اند",
    shown.map((t) => t.slug).join() === files.map((f) => f.slug).join(),
    shown.map((t) => t.slug).join(" · "),
  );
  const wrong: string[] = [];
  for (const f of files) {
    const id = shown.find((t) => t.slug === f.slug)?.id ?? randomUUID();
    const fromReal = await make(id);
    const got = await content(fromReal.json<{ id?: string }>().id ?? randomUUID());
    const wanted = new Map(f.elements.map((e) => [e.id, canonicalJson(e)]));
    if (!sameBoard(visible(got.doc), wanted)) wrong.push(`${f.slug} (${fromReal.statusCode})`);
  }
  check(
    "بوردِ هر قالب همان عنصرهای فایلش را دارد، تا آخرین فیلد",
    wrong.length === 0,
    wrong.length === 0 ? `${files.length} قالب` : wrong.join(" · "),
  );
} finally {
  const child = await node.catch(() => null);
  if (child !== null && child.exitCode === null && child.signalCode === null) await killNode(child);
  await pool.query("DELETE FROM templates WHERE id = ANY($1)", [templates]);
  await gauge.close();
}

finish("بوردِ نو از یک بورد یا قالب: کامل، مستقل، بدونِ نشت");
