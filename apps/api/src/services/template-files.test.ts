import { hbElement, template, type HbElement } from "@hamboom/shared-types";
import { boardRoots, getSchemaVersion, readDocument, SCHEMA_VERSION } from "@hamboom/ydoc-schema";
import { describe, expect, it } from "vitest";

import { openBoardDoc } from "./board-doc.ts";
import { readTemplateFiles, templateDoc } from "./template-files.ts";

/**
 * قالب‌های `apps/api/templates/*.json` همان چیزی‌اند که هر بوردِ «از قالب» با آن شروع می‌شود. یک عنصرِ ردشده یا یک مرجعِ گم‌شده
 * این‌جا خطا نمی‌دهد: عنصر بی‌صدا از بوردِ کاربر جا می‌مانَد (`visibleElements` در `board-doc.ts`).
 */
const files = readTemplateFiles();
const byId = (elements: readonly HbElement[]) => new Map(elements.map((e) => [e.id, e]));

describe("فهرستِ قالب‌ها", () => {
  it("ده قالب است، با ترتیبِ پیوسته و نشانیِ یکتا", () => {
    expect(files.map((f) => f.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(new Set(files.map((f) => f.slug)).size).toBe(files.length);
  });

  it("هر کدام در گالری نام و توضیح و دسته‌ی معتبر دارد", () => {
    for (const { order: _order, elements: _elements, ...entry } of files) {
      expect(template.omit({ id: true }).strict().safeParse(entry).error).toBeUndefined();
      expect(entry.title.length).toBeGreaterThan(0);
      // `boards.title` و `templates.title` هر دو ۱۶۰ نویسه‌اند و عنوانِ قالب نامِ پیش‌فرضِ بورد می‌شود.
      expect(entry.title.length).toBeLessThanOrEqual(160);
      expect(entry.description.length).toBeGreaterThan(0);
    }
  });
});

describe.each(files.map((f) => [f.slug, f] as const))("قالبِ %s", (_slug, file) => {
  it("همه‌ی عنصرهایش با قرارداد می‌خوانند و شناسه‌ی یکتا دارند", () => {
    for (const element of file.elements) {
      expect(hbElement.safeParse(element).error, element.id).toBeUndefined();
      expect(element.isDeleted).toBe(false);
    }
    expect(new Set(file.elements.map((e) => e.id)).size).toBe(file.elements.length);
  });

  it("تصویر ندارد: ردیفِ فایلی نیست که بوردِ نو صاحبش شود", () => {
    expect(file.elements.filter((e) => e.type === "image")).toEqual([]);
  });

  it("پیوندِ متن‌ها و خط‌ها دوطرفه است", () => {
    const all = byId(file.elements);
    for (const element of file.elements) {
      for (const bound of element.boundElements ?? []) {
        expect(all.has(bound.id), `${element.id} ⇒ ${bound.id}`).toBe(true);
      }
      const targets =
        element.type === "text"
          ? [element.containerId]
          : element.type === "arrow" || element.type === "line"
            ? [element.startBinding?.elementId, element.endBinding?.elementId]
            : [];
      for (const target of targets) {
        if (target === null || target === undefined) continue;
        const back = all.get(target)?.boundElements?.map((b) => b.id) ?? [];
        expect(back, `${element.id} ⇒ ${target}`).toContain(element.id);
      }
    }
  });

  it("سندش همان عنصرها را، با همان ترتیب، برمی‌گردانَد", () => {
    const doc = openBoardDoc([templateDoc(file)]);
    expect(getSchemaVersion(doc)).toBe(SCHEMA_VERSION);
    expect(boardRoots(doc).elements.size).toBe(file.elements.length);
    expect(byId(readDocument(doc).elements)).toEqual(byId(file.elements));
    doc.destroy();
  });

  it("بایت‌های سندش در هر ساخت یکی است؛ انتشارِ دوباره بلابِ نو نمی‌سازد", () => {
    expect(Buffer.from(templateDoc(file)).equals(Buffer.from(templateDoc(file)))).toBe(true);
  });
});
