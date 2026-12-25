import { hbElement, templateCategory } from "@hamboom/shared-types";
import { boardRoots, META_KEYS, SCHEMA_VERSION, writeElement } from "@hamboom/ydoc-schema";
import { readdirSync, readFileSync } from "node:fs";
import * as Y from "yjs";
import { z } from "zod";

/**
 * قالب‌های آماده‌ی همراهِ api — M7 گامِ ۴٫۵.
 *
 * `apps/api/templates/*.json` را `pnpm templates:build` با موتورِ واقعیِ بوم می‌سازد (چیدمانِ متنِ فارسی فقط آن‌جا درست است) و
 * `pnpm templates:publish` به دیتابیس و انبار می‌بَرد. api خودش این فایل‌ها را هنگامِ درخواست نمی‌خوانَد.
 */
const TEMPLATES_DIR = new URL("../../templates/", import.meta.url);

const templateFile = z.strictObject({
  slug: z.string().regex(/^[a-z]+(-[a-z]+)*$/),
  title: z.string().min(1).max(160),
  description: z.string().min(1),
  category: templateCategory,
  order: z.int().nonnegative(),
  elements: z.array(hbElement).min(1),
});
export type TemplateFile = z.infer<typeof templateFile>;

/** همه‌ی قالب‌ها به ترتیبِ گالری. فایلِ خراب یا نامِ ناهم‌خوان خطاست، نه قالبِ ناقص. */
export function readTemplateFiles(): TemplateFile[] {
  return readdirSync(TEMPLATES_DIR)
    .filter((name) => name.endsWith(".json"))
    .map((name) => {
      const parsed = templateFile.safeParse(
        JSON.parse(readFileSync(new URL(name, TEMPLATES_DIR), "utf8")),
      );
      if (!parsed.success) {
        throw new Error(`قالبِ ${name} با قرارداد نمی‌خواند:\n${z.prettifyError(parsed.error)}`);
      }
      if (`${parsed.data.slug}.json` !== name) {
        throw new Error(`نامِ فایلِ ${name} با نشانیِ داخلش (${parsed.data.slug}) یکی نیست.`);
      }
      return parsed.data;
    })
    .sort((a, b) => a.order - b.order);
}

/**
 * سندِ قالب.
 *
 * ★ شناسه‌ی نویسنده‌ی سند ثابت است تا بایت‌ها در هر ساخت یکی باشند: کلیدِ بلاب از محتوایش می‌آید و با شناسه‌ی تصادفیِ Yjs هر انتشار
 * بلابِ نو می‌ساخت. امن است، چون این سند هرگز ویرایش نمی‌شود؛ بوردِ کاربر سندِ خودش را از نو می‌سازد (`cleanBoardDoc`).
 */
export function templateDoc(file: TemplateFile): Uint8Array {
  // `createBoardDoc` نه: نسخه‌ی سند را با شناسه‌ی تصادفیِ خودش می‌نویسد، پیش از آن‌که بشود عوضش کرد.
  const doc = new Y.Doc();
  doc.clientID = 1;
  const roots = boardRoots(doc);
  doc.transact(() => {
    roots.meta.set(META_KEYS.schemaVersion, SCHEMA_VERSION);
    for (const element of file.elements) writeElement(roots.elements, element);
  });
  const bytes = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  return bytes;
}
