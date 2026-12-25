/** هسته‌ی انتشارِ قالب، جدا از CLI تا `pnpm boards:copy` هم همان را صدا بزند. شرح: [templates-publish.ts](templates-publish.ts). */
import { createHash, randomUUID } from "node:crypto";

import type { ObjectStore } from "@hamboom/storage";
import type pg from "pg";

import { templateDoc, type TemplateFile } from "../apps/api/src/services/template-files.ts";
import { TEMPLATE_DOC_PREFIX } from "./blob-catalog.ts";

export type Outcome = "created" | "updated" | "unchanged" | "retired";

export async function publishTemplate(
  pool: pg.Pool,
  snapshots: ObjectStore,
  file: TemplateFile,
): Promise<Outcome> {
  const { rows: before } = await pool.query<{ deleted: boolean }>(
    "SELECT deleted_at IS NOT NULL AS deleted FROM templates WHERE slug = $1",
    [file.slug],
  );
  if (before[0]?.deleted === true) return "retired";

  const bytes = templateDoc(file);
  const version = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  const key = `${TEMPLATE_DOC_PREFIX}${file.slug}/${version}.ybin`;
  if ((await snapshots.headObject(key)) === null) await snapshots.putObject(key, bytes);

  const { rowCount } = await pool.query(
    `INSERT INTO templates (id, slug, title, description, category, sort_order, doc_storage_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (slug) DO UPDATE
        SET title = EXCLUDED.title, description = EXCLUDED.description, category = EXCLUDED.category,
            sort_order = EXCLUDED.sort_order, doc_storage_key = EXCLUDED.doc_storage_key
      WHERE (templates.title, templates.description, templates.category, templates.sort_order,
             templates.doc_storage_key)
            IS DISTINCT FROM
            (EXCLUDED.title, EXCLUDED.description, EXCLUDED.category, EXCLUDED.sort_order,
             EXCLUDED.doc_storage_key)`,
    [randomUUID(), file.slug, file.title, file.description, file.category, file.order, key],
  );
  if (rowCount === 0) return "unchanged";
  return before.length === 0 ? "created" : "updated";
}
