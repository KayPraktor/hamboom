/**
 * ★★ انتشارِ قالب‌ها — M7 گامِ ۴٫۵. فایل‌های `apps/api/templates/*.json` را به جدولِ `templates` و باکتِ snapshots می‌بَرد.
 *
 * ```bash
 * pnpm templates:publish                  # بعد از هر db:migrate و هر استقرار؛ دوباره‌اجرا بی‌اثر است
 * pnpm templates:publish -- --self-test   # روی PG و MinIOی زنده، با یک قالبِ موقت که خودش پاک می‌کند
 * ```
 *
 * بدونِ آن هیچ‌چیز نمی‌شکند، فقط گالریِ «بوردِ جدید» جز بوردِ خالی چیزی ندارد.
 *
 * ★ **بلاب پیش از ردیف:** ردیفِ بی‌بلاب یعنی کاربری که قالب را می‌زند ۵۰۰ می‌گیرد؛ بلابِ بی‌ردیف فقط یتیمی است که
 * `infra:sweep-orphans` می‌بَرد. نسخه‌ی قبلیِ بلاب هم به همین دلیل این‌جا پاک نمی‌شود: ممکن است کسی همین حالا بخواندش.
 *
 * ⚠️ قالبی که `deleted_at` دارد بازنشسته‌ی اپراتور است و انتشار زنده‌اش نمی‌کند. برعکسش هم خودکار نیست: فایلی که حذف شود ردیفش
 * می‌مانَد (بوردهای ساخته‌شده به آن اشاره دارند) و اپراتور باید `deleted_at` بزند.
 */
import { randomUUID } from "node:crypto";

import { databaseEnvSchema, loadEnv, s3EnvSchema } from "@hamboom/config";
import { createS3ObjectStore, type ObjectStore } from "@hamboom/storage";
import type pg from "pg";

import { createDbPool } from "../apps/api/src/plugins/db.ts";
import {
  readTemplateFiles,
  templateDoc,
  type TemplateFile,
} from "../apps/api/src/services/template-files.ts";
import { TEMPLATE_DOC_PREFIX } from "./blob-catalog.ts";
import { publishTemplate, type Outcome } from "./templates-publish-core.ts";

const OUTCOME_FA: Record<Outcome, string> = {
  created: "ساخته شد",
  updated: "به‌روز شد",
  unchanged: "بدونِ تغییر",
  retired: "بازنشسته است؛ دست نخورد",
};

async function selfTest(pool: pg.Pool, snapshots: ObjectStore): Promise<boolean> {
  const letters = [...randomUUID().replaceAll("-", "")].map((c) =>
    String.fromCharCode(97 + Number.parseInt(c, 16)),
  );
  const [sample] = readTemplateFiles();
  if (sample === undefined) throw new Error("هیچ قالبی در apps/api/templates نیست.");
  const file: TemplateFile = { ...sample, slug: `probe-${letters.join("")}`, title: "قالبِ سنجه" };
  const prefix = `${TEMPLATE_DOC_PREFIX}${file.slug}/`;
  const row = async (): Promise<{ id: string; title: string; key: string } | undefined> =>
    (
      await pool.query<{ id: string; title: string; key: string }>(
        "SELECT id, title, doc_storage_key AS key FROM templates WHERE slug = $1",
        [file.slug],
      )
    ).rows[0];

  let ok = true;
  const check = (label: string, passed: boolean, detail: string): void => {
    ok &&= passed;
    console.log(`${passed ? "✔" : "✖"} ${label}\n    ${detail}`);
  };

  try {
    // ۱) انبارِ خراب: ردیفی که بلاب ندارد نباید ساخته شود.
    const broken: ObjectStore = {
      ...snapshots,
      headObject: () => Promise.resolve(null),
      putObject: () => Promise.reject(new Error("انبار در دسترس نیست")),
    };
    const refused = await publishTemplate(pool, broken, file).then(
      () => false,
      () => true,
    );
    check(
      "انبارِ خراب ⇒ خطا، و هیچ ردیفی",
      refused && (await row()) === undefined,
      `خطا=${String(refused)}`,
    );

    // ۲) انتشارِ اول.
    const first = await publishTemplate(pool, snapshots, file);
    const created = await row();
    const stored = created === undefined ? null : await snapshots.getObject(created.key);
    check(
      "انتشارِ اول ⇒ ردیف و بلابِ خودش",
      first === "created" && stored !== null && Buffer.from(stored).equals(templateDoc(file)),
      `${first} · ${created?.key ?? "بی‌ردیف"}`,
    );

    // ۳) دوباره: نه ردیفی عوض می‌شود و نه بلابی اضافه.
    const again = await publishTemplate(pool, snapshots, file);
    const blobs = await snapshots.listPrefix(prefix);
    check(
      "انتشارِ دوباره ⇒ بی‌اثر",
      again === "unchanged" && blobs.length === 1,
      `${again} · ${String(blobs.length)} بلاب`,
    );

    // ۴) بلابِ گم‌شده (بازیابیِ ناقص): همان دستور برش می‌گرداند.
    if (created !== undefined) await snapshots.deleteObject(created.key);
    await publishTemplate(pool, snapshots, file);
    check(
      "بلابِ گم‌شده ⇒ برمی‌گردد",
      created !== undefined && (await snapshots.headObject(created.key)) !== null,
      created?.key ?? "بی‌ردیف",
    );

    // ۵) محتوای نو: همان شناسه، کلیدِ نو، و بلابِ قبلی تا جاروب می‌مانَد.
    const edited = { ...file, title: "قالبِ سنجه‌ی دوم", elements: file.elements.slice(0, 1) };
    const changed = await publishTemplate(pool, snapshots, edited);
    const after = await row();
    check(
      "محتوای نو ⇒ همان شناسه با کلیدِ نو، بلابِ قبلی سرِ جایش",
      changed === "updated" &&
        after?.id === created?.id &&
        after?.title === edited.title &&
        after.key !== created?.key &&
        (await snapshots.listPrefix(prefix)).length === 2,
      `${changed} · ${after?.key ?? "بی‌ردیف"}`,
    );

    // ۶) بازنشسته زنده نمی‌شود.
    await pool.query("UPDATE templates SET deleted_at = now() WHERE slug = $1", [file.slug]);
    const retired = await publishTemplate(pool, snapshots, file);
    check(
      "قالبِ بازنشسته ⇒ دست نمی‌خورد",
      retired === "retired" && (await row())?.key === after?.key,
      retired,
    );
  } finally {
    await pool.query("DELETE FROM templates WHERE slug = $1", [file.slug]);
    for (const key of await snapshots.listPrefix(prefix)) await snapshots.deleteObject(key);
  }
  return ok;
}

async function main(): Promise<void> {
  const env = loadEnv(databaseEnvSchema.and(s3EnvSchema));
  const pool = createDbPool({
    connectionString: env.DATABASE_URL,
    ssl: env.DATABASE_SSL,
    poolMax: 2,
  });
  const snapshots = createS3ObjectStore({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    defaultPresignTtl: env.S3_PRESIGN_TTL_SECONDS,
    bucket: env.S3_BUCKET_SNAPSHOTS,
  });
  try {
    if (process.argv.includes("--self-test")) {
      if (!(await selfTest(pool, snapshots))) process.exitCode = 1;
      return;
    }
    for (const file of readTemplateFiles()) {
      const outcome = await publishTemplate(pool, snapshots, file);
      console.log(`✔ ${file.slug} — ${OUTCOME_FA[outcome]}`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("✖", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
