/**
 * ★★★ سنجه‌ی تاریخچه‌ی نسخه — M7 فاز ۵، [ADR-077](../ARCHITECTURE_DECISIONS.md#adr-077).
 *
 * ```bash
 * pnpm boards:versions    # Postgres، Redis و MinIO باید بالا باشند (pnpm db:up && pnpm db:migrate)
 * ```
 *
 * `buildApp()`ِ واقعی و یک نودِ realtimeِ واقعی. ادعای اصلی: نسخه از فشرده‌سازی جان به در می‌بَرد، در حالی که فشرده‌سازی snapshotِ
 * هم‌زمانش را از انبار پاک کرده.
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

import { snapshotKey } from "@hamboom/realtime";
import { boardVersion, type BoardVersion } from "../packages/shared-types/src/index.ts";
import { boardRoots, createBoardDoc, writeAsset, writeElement } from "@hamboom/ydoc-schema";
import * as Y from "yjs";

import { VERSION_PREFIX } from "../apps/api/src/services/board-versions.ts";
import { imageElement, openBoardGauge, type GaugeResponse } from "./board-gauge-kit.ts";
import {
  connectClient,
  createReporter,
  killNode,
  reaches,
  sameBoard,
  startNode,
  sticky,
  visible,
} from "./rt-probe-kit.ts";
import { seedToken } from "./rt-seed.ts";

const PORT = 15_397;
const SECRET_TEXT = "متنِ محرمانه‌ی عنصرِ حذف‌شده";
const DAY = 86_400_000;
const { check, finish } = createReporter();
const gauge = await openBoardGauge();
const { pool, snapshots, faults, user, team, board, member, file, call, appendUpdate } = gauge;

const strict = boardVersion.strict();
const versionsOf = async (boardId: string, auth: string): Promise<BoardVersion[]> => {
  const res = await call("GET", `/boards/${boardId}/versions`, auth);
  return res.statusCode === 200 ? res.json<{ versions: BoardVersion[] }>().versions : [];
};
const save = (boardId: string, auth: string, label = "سنجه") =>
  call("POST", `/boards/${boardId}/versions`, auth, { kind: "manual", label });
const bytesOf = (boardId: string, versionId: string, auth: string) =>
  call("GET", `/boards/${boardId}/versions/${versionId}/snapshot`, auth);
/** سندِ یک پاسخِ محتوا؛ پاسخِ ناموفق سندِ تهی می‌دهد تا چک قرمز شود، نه اینکه سنجه بشکند. */
const docOf = (res: GaugeResponse): Y.Doc => {
  const doc = new Y.Doc();
  if (res.statusCode === 200) Y.applyUpdate(doc, res.rawPayload);
  return doc;
};
const rowCount = async (boardId: string): Promise<number> =>
  (
    await pool.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM board_versions WHERE board_id = $1",
      [boardId],
    )
  ).rows[0]!.n;
/** همان فرمانی که cron می‌زند. */
function cli(script: string, ...args: string[]): { code: number | null; out: string } {
  const run = spawnSync(
    process.execPath,
    ["--env-file-if-exists=.env", `scripts/${script}`, ...args],
    { encoding: "utf8" },
  );
  return { code: run.status, out: run.stdout + run.stderr };
}
const autoVersion = (...boards: string[]) =>
  cli("boards-auto-version.ts", ...boards.map((b) => `--board=${b}`));
/** ردیفِ نسخه بدونِ فایل، با سنِ دلخواه؛ برای قاعده‌ی انقضا و سقف. */
async function agedVersion(boardId: string, daysAgo: number, retentionDays: number) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO board_versions (id, board_id, kind, label, storage_key, seq_upto, byte_size, state_vector, retention_days, created_at)
     VALUES ($1, $2, 'manual', 'کهنه', $3, 1, 1, '\\x00', $4, now() - make_interval(days => $5))`,
    [id, boardId, `${VERSION_PREFIX}${boardId}/${id}.ybin`, retentionDays, daysAgo],
  );
  return id;
}

try {
  const owner = await user("صاحب");
  const editor = await user("ویرایشگر");
  const viewer = await user("بیننده");
  const outsider = await user("غریبه");
  const teamId = await team(owner.id, true);
  const id = await board(teamId, owner.id, "بوردِ سنجه");
  await member(id, editor.id, "editor");
  await member(id, viewer.id, "viewer");
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const picture = await file(teamId, id, owner.id, png);

  const doc = createBoardDoc();
  const { elements, assets } = boardRoots(doc);
  doc.transact(() => {
    for (let i = 0; i < 40; i++) writeElement(elements, sticky(`stk_${i}`, i));
    writeElement(elements, sticky("gone", 1, SECRET_TEXT));
    writeElement(elements, imageElement("img", picture.id));
    writeAsset(assets, {
      fileId: picture.id,
      bucket: gauge.config.S3_BUCKET_ASSETS,
      key: picture.key,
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
  await snapshots.putObject(snapshotKey(id, 5), snapBytes);
  await pool.query(
    `INSERT INTO board_snapshots (id, board_id, seq_upto, storage_key, state_vector, byte_size, element_count)
     VALUES ($1, $2, 5, $3, $4, $5, 42)`,
    [
      randomUUID(),
      id,
      snapshotKey(id, 5),
      Buffer.from(Y.encodeStateVector(doc)),
      snapBytes.byteLength,
    ],
  );
  const beforeTail = Y.encodeStateVector(doc);
  doc.transact(() => {
    elements.get("gone")?.set("isDeleted", true);
    writeElement(elements, sticky("tail", 99, "بعد از snapshot"));
  });
  await appendUpdate(id, 6, Y.encodeStateAsUpdate(doc, beforeTail));

  // ── ۱) ثبت و خواندن ─────────────────────────────────────────────────
  const made = await save(id, editor.auth, "  پیش از جلسه ");
  const first = made.json<BoardVersion>();
  check(
    "ویرایشگر نسخه‌ی نام‌دار می‌سازد و پاسخ همان قرارداد است",
    made.statusCode === 200 &&
      strict.safeParse(first).success &&
      first.kind === "manual" &&
      first.label === "پیش از جلسه" &&
      first.createdBy?.id === editor.id,
    `${made.statusCode} · «${String(first.label)}» · ${String(first.createdBy?.displayName)}`,
  );
  const content = await bytesOf(id, first.id ?? randomUUID(), editor.auth);
  const got = docOf(content);
  check(
    "محتوای نسخه همان عنصرهای دیدنیِ همان لحظه است (snapshot + دنباله‌ی لاگ)، با همان شناسه‌ی تصویر",
    content.statusCode === 200 &&
      content.headers["content-type"] === "application/octet-stream" &&
      content.headers["cache-control"] === "no-store" &&
      visible(got).size === 42 &&
      sameBoard(visible(got), visible(doc)) &&
      boardRoots(got).assets.size === 1,
    `${content.statusCode} · ${visible(got).size} عنصر از ${visible(doc).size} · ${boardRoots(got).assets.size} دارایی`,
  );
  check(
    "★★ متنِ حذف‌شده در فایلِ نسخه نیست",
    Buffer.from(snapBytes).includes(SECRET_TEXT) &&
      content.rawPayload.byteLength > 1_000 &&
      !content.rawPayload.includes(SECRET_TEXT),
    `${content.rawPayload.byteLength} بایت · ${content.rawPayload.includes(SECRET_TEXT) ? "نشت!" : "پاک"}`,
  );

  const pre = await call("POST", `/boards/${id}/versions`, owner.auth, { kind: "pre_restore" });
  const second = pre.json<BoardVersion>();
  const list = await versionsOf(id, owner.auth);
  const gapDays =
    list.length === 2 && list[1]!.expiresAt !== null
      ? (Date.parse(list[1]!.expiresAt) - Date.parse(list[0]!.createdAt)) / DAY
      : NaN;
  check(
    "فهرست تازه‌ترین را اول می‌آورد و همه همان قراردادند",
    list.length === 2 &&
      list[0]!.id === second.id &&
      list[1]!.id === first.id &&
      list.every((v) => strict.safeParse(v).success) &&
      list[0]!.kind === "pre_restore" &&
      list[0]!.label === null,
    list.map((v) => `${v.kind}/${String(v.label)}`).join(" ← "),
  );
  check(
    "★ آخرین نسخه تاریخِ پاک‌شدن ندارد؛ قبلی ۷ روز بعد از آمدنِ نسخه‌ی بعدی پاک می‌شود (فضای شخصی)",
    list[0]?.expiresAt === null && Math.abs(gapDays - 7) < 0.001,
    `آخری ${String(list[0]?.expiresAt)} · قبلی ${gapDays.toFixed(3)} روز`,
  );

  // ── ۲) چه کسی می‌بیند ────────────────────────────────────────────────
  const paths: [string, "GET" | "POST", string, object?][] = [
    ["فهرست", "GET", `/boards/${id}/versions`],
    ["ثبت", "POST", `/boards/${id}/versions`, { kind: "manual", label: "نباید" }],
    ["محتوا", "GET", `/boards/${id}/versions/${first.id}/snapshot`],
  ];
  const refused: string[] = [];
  for (const [name, method, url, body] of paths) {
    const codes = [
      (await call(method, url, viewer.auth, body)).statusCode,
      (await call(method, url, outsider.auth, body)).statusCode,
      (await call(method, url, null, body)).statusCode,
    ];
    refused.push(`${name} ${codes.join("/")}`);
  }
  check(
    "★★ بیننده و غریبه ۴۰۳ و بدونِ ورود ۴۰۱، روی هر سه مسیر",
    refused.every((r) => r.endsWith("403/403/401")) && (await rowCount(id)) === 2,
    refused.join(" · "),
  );
  const otherBoard = await board(await team(outsider.id, true), outsider.id, "بوردِ غریبه");
  const crossed = await bytesOf(otherBoard, first.id ?? randomUUID(), outsider.auth);
  const malformed = [
    (await call("GET", "/boards/nope/versions", owner.auth)).statusCode,
    (await bytesOf(id, "nope", owner.auth)).statusCode,
    (await call("POST", `/boards/${id}/versions`, owner.auth, { kind: "auto" })).statusCode,
    (await call("POST", `/boards/${id}/versions`, owner.auth, { kind: "manual" })).statusCode,
  ];
  check(
    "★★ نسخه‌ی یک بورد از راهِ بوردِ دیگر خوانده نمی‌شود؛ ورودیِ بدشکل ۴۰۰ است",
    crossed.statusCode === 404 && malformed.every((c) => c === 400),
    `${crossed.statusCode} · ${malformed.join("/")}`,
  );

  // ── ۳) فشرده‌سازیِ واقعی ─────────────────────────────────────────────
  const child = await startNode(PORT, 3);
  const keysBefore = await snapshots.listPrefix(`${id}/`);
  let keysAfter: string[] = [];
  let compactions = 0;
  try {
    const client = await connectClient(
      PORT,
      id,
      await seedToken(owner.id, id, "owner"),
      new Y.Doc(),
    );
    for (let round = 0; round < 2; round++) {
      const from = (await snapshots.listPrefix(`${id}/`)).join();
      for (let i = 0; i < 3; i++) {
        client.doc.transact(() =>
          writeElement(boardRoots(client.doc).elements, sticky(`r${round}_${i}`, i)),
        );
        await reaches(() => client.seq() >= 6 + round * 3 + i + 1);
      }
      const started = Date.now();
      while (Date.now() - started < 10_000) {
        keysAfter = await snapshots.listPrefix(`${id}/`);
        if (keysAfter.join() !== from && keysAfter.length === 1) break;
        await new Promise((r) => setTimeout(r, 50));
      }
      if (keysAfter.join() !== from) compactions += 1;
    }
    await client.close();
  } finally {
    await killNode(child);
  }
  const later = await bytesOf(id, first.id ?? randomUUID(), owner.auth);
  check(
    "★★★ بعد از دو فشرده‌سازیِ واقعی که snapshotِ آن روز را پاک کرد، نسخه هنوز همان است",
    compactions === 2 &&
      keysBefore.length === 1 &&
      !keysAfter.includes(keysBefore[0]!) &&
      later.statusCode === 200 &&
      later.rawPayload.equals(content.rawPayload),
    `${compactions} فشرده‌سازی · snapshotِ قدیم ${keysAfter.includes(keysBefore[0] ?? "?") ? "ماند" : "پاک شد"} · نسخه ${later.statusCode}، ${later.rawPayload.byteLength} بایت`,
  );

  // ── ۴) شکست‌ها ───────────────────────────────────────────────────────
  const before = await rowCount(id);
  faults.missingReads = 1;
  faults.blobReads = 0;
  const raced = await save(id, owner.auth, "وسطِ فشرده‌سازی");
  const racedReads = faults.blobReads;
  const racedDoc = docOf(
    await bytesOf(id, raced.json<BoardVersion>().id ?? randomUUID(), owner.auth),
  );
  check(
    "فشرده‌سازی وسطِ ثبت snapshot را عوض کرد ⇒ دوباره می‌خوانَد و نسخه کامل است",
    raced.statusCode === 200 && racedReads === 2 && visible(racedDoc).size === 48,
    `${raced.statusCode} · ${racedReads} خواندن · ${visible(racedDoc).size} عنصر`,
  );
  faults.missingReads = 100;
  const lost = await save(id, owner.auth, "ناقص");
  faults.missingReads = 0;
  check(
    "★★ snapshotِ گم‌شده ⇒ خطای صریح، نه نسخه‌ی بی‌صدا ناقص",
    lost.statusCode === 500 && (await rowCount(id)) === before + 1,
    `${lost.statusCode} · ${await rowCount(id)} ردیف`,
  );
  await snapshots.deleteObject(`${VERSION_PREFIX}${id}/${second.id}.ybin`);
  const gone = await bytesOf(id, second.id ?? randomUUID(), owner.auth);
  check(
    "نسخه‌ای که فایلش نیست ⇒ خطای صریح، نه بوردِ خالی",
    gone.statusCode === 500,
    `${gone.statusCode} · ${gone.json<{ error?: { message: string } }>().error?.message ?? ""}`,
  );

  // ── ۵) مرزها ────────────────────────────────────────────────────────
  const empty = await board(teamId, owner.id, "بوردِ خالی");
  const emptyMade = await save(empty, owner.auth);
  const emptyBytes = await bytesOf(
    empty,
    emptyMade.json<BoardVersion>().id ?? randomUUID(),
    owner.auth,
  );
  check(
    "بوردِ خالی هم نسخه می‌گیرد و نسخه‌اش باز می‌شود",
    emptyMade.statusCode === 200 &&
      emptyBytes.statusCode === 200 &&
      visible(docOf(emptyBytes)).size === 0,
    `${emptyMade.statusCode} · ${emptyBytes.statusCode}`,
  );

  const capped = await board(teamId, owner.id, "بوردِ پُر");
  for (let i = 0; i < 100; i++) await agedVersion(capped, 0, 7);
  const over = await save(capped, owner.auth);
  check(
    "سقفِ ۱۰۰ نسخه‌ی کاربرساخته برای هر بورد",
    over.statusCode === 409 && (await rowCount(capped)) === 100,
    `${over.statusCode} · ${over.json<{ error?: { message: string } }>().error?.message ?? ""}`,
  );

  // انقضا: نسخه‌ی ۲۰روزه‌ی ۷روزه که نسخه‌ی بعدش ۱۰ روز پیش آمده، منقضی است؛ همان با ۹۰ روز نه.
  const aged = await board(teamId, owner.id, "بوردِ کهنه");
  const dead = await agedVersion(aged, 20, 7);
  const kept = await agedVersion(aged, 19, 90);
  const latest = await agedVersion(aged, 10, 7);
  const shown = (await versionsOf(aged, owner.auth)).map((v) => v.id);
  check(
    "★ منقضی‌شده دیده و خوانده نمی‌شود؛ مهلتِ وعده‌داده‌شده و آخرین نسخه می‌مانند",
    shown.join() === [latest, kept].join() &&
      (await bytesOf(aged, dead, owner.auth)).statusCode === 404,
    `${shown.length} نسخه`,
  );
  // حذفِ واقعی هم همان قاعده را می‌خواند. ⚠️ روی کلِ دیتابیس است، ولی فقط چیزی را می‌بَرد که api همین حالا هم نشان نمی‌دهد.
  const report = cli("purge-versions.ts");
  const afterReport = await rowCount(aged);
  const deleted = cli("purge-versions.ts", "--delete");
  const left = await pool.query<{ id: string }>(
    "SELECT id FROM board_versions WHERE board_id = $1 ORDER BY created_at DESC",
    [aged],
  );
  check(
    "★★ نگهداشت: گزارش چیزی پاک نمی‌کند و `--delete` فقط منقضی را می‌بَرد، نه آخرین نسخه را",
    report.code === 0 &&
      afterReport === 3 &&
      deleted.code === 0 &&
      left.rows.map((r) => r.id).join() === [latest, kept].join(),
    `گزارش ${String(report.code)} با ${afterReport} ردیف · حذف ${String(deleted.code)} با ${left.rows.length} ردیف`,
  );

  const proTeam = await team(owner.id, false);
  const upgraded = await board(proTeam, owner.id, "بوردِ ارتقا");
  const old = await agedVersion(upgraded, 20, 7);
  await agedVersion(upgraded, 10, 7);
  const onFree = (await versionsOf(upgraded, owner.auth)).length;
  await pool.query(
    `INSERT INTO subscriptions (id, team_id, plan_code, status, period, seats, current_period_start, current_period_end)
     VALUES ($1, $2, 'pro', 'active', 'monthly', 1, now(), now() + interval '30 days')`,
    [randomUUID(), proTeam],
  );
  const onPro = await versionsOf(upgraded, owner.auth);
  const stamped = (await save(upgraded, owner.auth)).json<BoardVersion>();
  const { rows: stamp } = await pool.query<{ retention_days: number }>(
    "SELECT retention_days FROM board_versions WHERE id = $1",
    [stamped.id ?? randomUUID()],
  );
  check(
    "ارتقا به حرفه‌ای مهلتِ نسخه‌های موجود را بلند می‌کند و نسخه‌ی نو مهرِ ۳۰ روز می‌خورَد",
    onFree === 1 && onPro.some((v) => v.id === old) && stamp[0]?.retention_days === 30,
    `رایگان ${onFree} · حرفه‌ای ${onPro.length} · مهر ${String(stamp[0]?.retention_days)}`,
  );

  // ── ۶) نسخه‌ی خودکارِ شبانه ────────────────────────────────────────────
  const active = await board(teamId, owner.id, "بوردِ فعال");
  const untouched = await board(teamId, owner.id, "بوردِ دست‌نخورده");
  const trashed = await board(teamId, owner.id, "بوردِ سطل");
  const named = await board(teamId, owner.id, "بوردِ تازه نسخه‌شده");
  const broken = await board(teamId, owner.id, "بوردِ خراب");
  const stickyUpdate = (key: string): Uint8Array => {
    const d = createBoardDoc();
    d.transact(() => writeElement(boardRoots(d).elements, sticky(key, 1)));
    return Y.encodeStateAsUpdate(d);
  };
  for (const b of [active, trashed, named]) await appendUpdate(b, 1, stickyUpdate("a"));
  await pool.query("UPDATE boards SET deleted_at = now() WHERE id = $1", [trashed]);
  await save(named, owner.auth);
  await pool.query(
    `INSERT INTO board_snapshots (id, board_id, seq_upto, storage_key, state_vector, byte_size, element_count)
     VALUES ($1, $2, 3, $3, '\\x00', 1, 1)`,
    [randomUUID(), broken, `${broken}/گم‌شده.ybin`],
  );
  const nightly = [broken, active, untouched, trashed, named];
  const night1 = autoVersion(...nightly);
  const counts1 = await Promise.all(nightly.map(rowCount));
  const auto = (await versionsOf(active, owner.auth))[0];
  check(
    "★ فقط بوردی که بعد از آخرین نسخه‌اش عوض شده نسخه‌ی خودکار می‌گیرد؛ سطل، دست‌نخورده و تازه‌نسخه‌شده نه",
    counts1.join() === "0,1,0,0,1" && auto?.kind === "auto" && auto.createdBy === null,
    `خراب/فعال/دست‌نخورده/سطل/نسخه‌دار = ${counts1.join("/")} · ${String(auto?.kind)}`,
  );
  check(
    "★★ یک بوردِ خراب شب را متوقف نمی‌کند، ولی فرمان با کدِ خطا تمام می‌شود و نامش را می‌گوید",
    night1.code === 1 && night1.out.includes(broken) && counts1[1] === 1,
    `کد ${String(night1.code)}`,
  );
  const night2 = autoVersion(active, untouched, named);
  const counts2 = await Promise.all([active, untouched, named].map(rowCount));
  await appendUpdate(active, 2, stickyUpdate("b"));
  const night3 = autoVersion(active);
  check(
    "شبِ بی‌تغییر نسخه‌ی تکراری نمی‌سازد، و شبِ بعد از تغییر یکی می‌سازد",
    night2.code === 0 &&
      counts2.join() === "1,0,1" &&
      night3.code === 0 &&
      (await rowCount(active)) === 2,
    `شبِ دوم ${counts2.join("/")} · شبِ سوم ${await rowCount(active)}`,
  );

  // ── ۷) هزینه ────────────────────────────────────────────────────────
  const big = await board(teamId, owner.id, "بوردِ بزرگ");
  const bigDoc = createBoardDoc();
  bigDoc.transact(() => {
    for (let i = 0; i < 5_000; i++) writeElement(boardRoots(bigDoc).elements, sticky(`b_${i}`, i));
  });
  await appendUpdate(big, 1, Y.encodeStateAsUpdate(bigDoc));
  const t0 = performance.now();
  const bigMade = await save(big, owner.auth);
  const took = performance.now() - t0;
  check(
    "بوردِ ۵۰۰۰ عنصری در زیرِ ۳ ثانیه",
    bigMade.statusCode === 200 && took < 3_000,
    `${bigMade.statusCode} · ${took.toFixed(0)}ms`,
  );
  await pool.query("UPDATE board_updates SET byte_size = 50000000 WHERE board_id = $1", [big]);
  const huge = await save(big, owner.auth);
  check(
    "بوردی که حافظه‌ی api را پُر می‌کند پیش از خواندن رد می‌شود",
    huge.statusCode === 409,
    `${huge.statusCode} · ${huge.json<{ error?: { message: string } }>().error?.message ?? ""}`,
  );
} finally {
  await gauge.close();
}

finish("تاریخچه‌ی نسخه: کامل، ماندگار، فقط برای ویرایشگر");
