/**
 * ★★★ سنجه‌ی کلاس‌های بلابِ باکتِ snapshots: قالب و نسخه‌ی بورد — M7 گام‌های ۴٫۱ و ۵٫۱ (یافته‌ی F-3). روی CLIهای **واقعی**،
 * Postgres و MinIOی زنده.
 *
 * ```bash
 * pnpm templates:blobs
 * ```
 *
 * هر دو در همان باکتِ snapshots می‌نشینند. اگر جاروب، پشتیبان یا بازیابی کلاسی را نشناسد، هیچ‌چیز خطا نمی‌دهد: جاروبِ هفتگی
 * فایلش را پاک می‌کند و مشقِ بازیابی نبودش را نمی‌بیند. این‌جا هر سه با یک ردیفِ واقعی و یک بلابِ واقعی از هر کلاس اجرا می‌شوند.
 *
 * ⚠️⚠️ **این سنجه `sweep-orphans --delete` را واقعاً می‌زند**، پس هرگز روی باکت‌های خودِ ماشین نه: هر سه باکت با env به باکت‌های
 * `…-tpl-probe` عوض می‌شوند، و پیش از هر حذف، گزارشِ همان اسکریپت باید **نامِ باکتِ probe** را چاپ کرده باشد و نامِ باکتِ واقعی را نه.
 */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";

import { backupEnvSchema, databaseEnvSchema, loadEnv, s3EnvSchema } from "@hamboom/config";
import { createS3ObjectStore, ensureBucket, type ObjectStore } from "@hamboom/storage";
import * as Y from "yjs";

import { createDbPool } from "../apps/api/src/plugins/db.ts";
import { VERSION_PREFIX } from "../apps/api/src/services/board-versions.ts";
import { latestStorageManifest, mirrorKeyOf } from "./backup-run.ts";
import { TEMPLATE_DOC_PREFIX } from "./blob-catalog.ts";

const PROBE = {
  S3_BUCKET_SNAPSHOTS: "hamboom-snapshots-tpl-probe",
  S3_BUCKET_ASSETS: "hamboom-assets-tpl-probe",
  S3_BUCKET_BACKUPS: "hamboom-backups-tpl-probe",
} as const;

const env = loadEnv(databaseEnvSchema.and(s3EnvSchema).and(backupEnvSchema));
const base = {
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  accessKeyId: env.S3_ACCESS_KEY_ID,
  secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
  defaultPresignTtl: env.S3_PRESIGN_TTL_SECONDS,
};

let fail = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) fail += 1;
  console.log(`${ok ? "✔" : "✖"} ${label}\n    ${detail}`);
}

/** یک CLIِ واقعی با باکت‌های probe. خروجی و کدِ خروج را می‌دهد، هرگز throw نمی‌کند. */
function cli(script: string, ...args: string[]): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ["--env-file-if-exists=.env", `scripts/${script}`, ...args],
      { env: { ...process.env, ...PROBE }, stdio: ["ignore", "pipe", "pipe"] },
    );
    let out = "";
    child.stdout.on("data", (c: Buffer) => (out += c.toString()));
    child.stderr.on("data", (c: Buffer) => (out += c.toString()));
    child.once("exit", (code) => resolve({ code: code ?? -1, out }));
  });
}

async function empty(store: ObjectStore): Promise<void> {
  for (const key of await store.listPrefix("")) await store.deleteObject(key);
}

const pool = createDbPool({
  connectionString: env.DATABASE_URL,
  ssl: env.DATABASE_SSL,
  poolMax: 2,
});
const stores = {
  snapshots: createS3ObjectStore({ ...base, bucket: PROBE.S3_BUCKET_SNAPSHOTS }),
  assets: createS3ObjectStore({ ...base, bucket: PROBE.S3_BUCKET_ASSETS }),
  backups: createS3ObjectStore({ ...base, bucket: PROBE.S3_BUCKET_BACKUPS }),
};
const slug = `probe-${randomUUID().slice(0, 8)}`;
const userId = randomUUID();
const teamId = randomUUID();
const boardId = randomUUID();
/** هر کلاس: پیشوندِ خودش، یک فایلِ ثبت‌شده، و یک فایلِ بی‌مرجع زیرِ همان پیشوند. */
const classes = [
  { name: "قالب", prefix: `${TEMPLATE_DOC_PREFIX}${slug}/` },
  { name: "نسخه‌ی بورد", prefix: `${VERSION_PREFIX}${boardId}/` },
].map((c) => ({ ...c, key: `${c.prefix}kept.ybin`, junkKey: `${c.prefix}dead.ybin` }));
const [templateClass, versionClass] = classes as [(typeof classes)[0], (typeof classes)[0]];

try {
  for (const bucket of Object.values(PROBE)) await ensureBucket({ ...base, bucket });
  for (const store of Object.values(stores)) await empty(store);

  const doc = new Y.Doc();
  doc.getMap("elements").set("a", { x: 1 });
  const bytes = Y.encodeStateAsUpdate(doc);
  for (const c of classes) {
    await stores.snapshots.putObject(c.key, bytes);
    await stores.snapshots.putObject(c.junkKey, bytes);
  }
  await pool.query(
    `INSERT INTO templates (id, slug, title, category, doc_storage_key)
     VALUES ($1, $2, 'قالبِ سنجه', 'other', $3)`,
    [randomUUID(), slug, templateClass.key],
  );
  await pool.query(
    "INSERT INTO users (id, display_name, presence_color) VALUES ($1, 'سنجه', '#4c8bf5')",
    [userId],
  );
  await pool.query(
    "INSERT INTO teams (id, slug, name, owner_user_id) VALUES ($1, $2, 'سنجه', $3)",
    [teamId, slug, userId],
  );
  await pool.query(
    "INSERT INTO boards (id, team_id, created_by, title) VALUES ($1, $2, $3, 'سنجه')",
    [boardId, teamId, userId],
  );
  await pool.query(
    `INSERT INTO board_versions (id, board_id, kind, storage_key, seq_upto, byte_size, state_vector, retention_days)
     VALUES ($1, $2, 'auto', $3, 1, $4, $5, 7)`,
    [
      randomUUID(),
      boardId,
      versionClass.key,
      bytes.byteLength,
      Buffer.from(Y.encodeStateVector(doc)),
    ],
  );
  // ساعتِ انبار و میزبان چند میلی‌ثانیه با هم فرق دارند؛ «سنِ منفی» یعنی «جوان» و حذف نمی‌شود.
  await new Promise((r) => setTimeout(r, 1_500));

  // ── گاردِ خودِ سنجه: گزارش باید روی باکت‌های probe باشد، وگرنه حذفی در کار نیست ──
  const dry = await cli("sweep-orphans.ts", "--min-age-hours=0");
  const onProbe =
    dry.code === 0 &&
    dry.out.includes(`── ${PROBE.S3_BUCKET_SNAPSHOTS} ──`) &&
    dry.out.includes(`── ${PROBE.S3_BUCKET_ASSETS} ──`) &&
    !dry.out.includes(`── ${env.S3_BUCKET_SNAPSHOTS} ──`);
  if (!onProbe) {
    throw new Error(`جاروب روی باکتِ probe نبود؛ هیچ حذفی انجام نشد.\n${dry.out}`);
  }

  const swept = await cli("sweep-orphans.ts", "--min-age-hours=0", "--delete");
  for (const c of classes) {
    const kept = (await stores.snapshots.getObject(c.key)) !== null;
    const junkGone = (await stores.snapshots.getObject(c.junkKey)) === null;
    check(
      `★★ ${c.name}: جاروبِ واقعی با \`--delete\` فایلِ ثبت‌شده را نگه می‌دارد و فایلِ بی‌مرجع را پاک می‌کند`,
      swept.code === 0 && kept && junkGone,
      `کد ${String(swept.code)} · فایل ${kept ? "ماند" : "پاک شد!"} · زباله ${junkGone ? "پاک شد" : "ماند"}`,
    );
    if (!kept) await stores.snapshots.putObject(c.key, bytes); // ادامه‌ی چک‌ها مستقل بمانَد
  }

  const backup = await cli("backup-storage.ts");
  for (const c of classes) {
    const mirrored = await stores.backups.getObject(mirrorKeyOf(PROBE.S3_BUCKET_SNAPSHOTS, c.key));
    check(
      `${c.name}: آینه‌ی شبانه بایتش را می‌بَرد`,
      backup.code === 0 && mirrored !== null && Buffer.from(mirrored).equals(Buffer.from(bytes)),
      `کد ${String(backup.code)} · ${mirrored === null ? "در آینه نیست" : `${String(mirrored.byteLength)} بایت، برابرِ اصل`}`,
    );
    const restored = await cli("restore-storage.ts", "--bucket=snapshots", `--prefix=${c.prefix}`);
    check(
      `${c.name}: بازیابی از آینه آن را می‌شناسد و بازش می‌کند`,
      restored.code === 0 && restored.out.includes("1 ردیفِ کاتالوگ"),
      `کد ${String(restored.code)} · ${restored.out.split("\n").find((l) => l.includes("ردیفِ کاتالوگ")) ?? "بدونِ خطِ کاتالوگ"}`,
    );
  }

  // ★ همان بازیابی وقتی آینه فایلِ ثبت‌شده را از دست داده: ردیف هست، بایت و ورودیِ مانیفست نه.
  //   همان پیشوند یک شیءِ دیگر دارد تا قرمزی از «دامنه‌ی خالی» نیاید.
  const latest = await latestStorageManifest(stores.backups);
  if (latest === null) throw new Error("مانیفستِ آینه پیدا نشد.");
  const { key: manifestKey, manifest } = latest;
  const [entry] = manifest.buckets[PROBE.S3_BUCKET_SNAPSHOTS] ?? [];
  if (entry === undefined) throw new Error("مانیفست هیچ ورودیِ snapshots ندارد.");
  for (const c of classes) {
    await stores.backups.putObject(mirrorKeyOf(PROBE.S3_BUCKET_SNAPSHOTS, c.junkKey), bytes);
    await stores.backups.deleteObject(mirrorKeyOf(PROBE.S3_BUCKET_SNAPSHOTS, c.key));
  }
  manifest.buckets[PROBE.S3_BUCKET_SNAPSHOTS] = classes.map((c) => ({ ...entry, key: c.junkKey }));
  await stores.backups.putObject(manifestKey, Buffer.from(JSON.stringify(manifest), "utf8"));
  for (const c of classes) {
    const broken = await cli("restore-storage.ts", "--bucket=snapshots", `--prefix=${c.prefix}`);
    const named = broken.out.includes(c.key);
    check(
      `★ ${c.name}: آینه‌ای که فایل را ندارد ⇒ بازیابی قرمز است و کلیدش را نام می‌بَرد`,
      broken.code !== 0 && named,
      `کد ${String(broken.code)} · کلید ${named ? "در گزارش هست" : "در گزارش نیست"}`,
    );
  }
} finally {
  await pool.query("DELETE FROM templates WHERE slug = $1", [slug]);
  await pool.query("DELETE FROM boards WHERE id = $1", [boardId]);
  await pool.query("DELETE FROM teams WHERE id = $1", [teamId]);
  await pool.query("DELETE FROM users WHERE id = $1", [userId]);
  for (const store of Object.values(stores)) await empty(store).catch(() => undefined);
  await pool.end();
}

console.log(
  fail === 0
    ? "\n✔ جاروب، آینه و بازیابی فایلِ قالب و فایلِ نسخه را می‌شناسند."
    : `\n✖ ${String(fail)} انتظار برآورده نشد`,
);
process.exit(fail === 0 ? 0 : 1);
