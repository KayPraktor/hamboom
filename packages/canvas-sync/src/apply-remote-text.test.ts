/**
 * @vitest-environment jsdom
 *
 * سطربندیِ نوشته‌ای که از سند می‌رسد: رفرش، تبِ دیگر، همتا.
 *
 * ⚠️ stubِ `canvas-core` به فونت نگاه نمی‌کند، پس باگِ «فونتِ نامعتبر» آن‌جا دیده نمی‌شد. این‌جا مثلِ مرورگر رفتار می‌شود: فونتی که
 * نامش درست نیست بی‌صدا نادیده گرفته می‌شود و فونتِ قبلی (پیش‌فرض: ۱۰ پیکسل) می‌مانَد. هر حرف نصفِ اندازه‌ی فونت است،
 * پس نوشته‌ی ۲۰ پیکسلی ۱۰ پیکسل در هر حرف جا می‌گیرد. عددِ واقعی فقط در مرورگر: `apps/web/e2e/shapes-pen.spec.ts`.
 */
import { clearMeasureCache, createSticky } from "@hamboom/canvas-core";
import type { CanvasDocument } from "@hamboom/canvas-core/sync";
import type { HbElement } from "@hamboom/shared-types";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { HB_FONT_NAME } from "../../canvas-core/src/theme/tokens";
import {
  applyRemoteChangesToScene,
  FONT_NAME,
  replaceSceneDocument,
  type CanvasApi,
} from "./apply-remote.ts";

/** پهنای حرف‌ها تا وقتی فونتِ جایگزین به‌جای فونتِ بوم نشسته، نسبت به فونتِ بوم. */
let fallbackScale = 1;

beforeAll(() => {
  let font = "10px sans-serif";
  const context = {
    get font() {
      return font;
    },
    set font(next: string) {
      if (next.endsWith(`px ${HB_FONT_NAME}`)) font = next;
    },
    measureText: (text: string) => ({
      width: ((text.length * Number.parseFloat(font)) / 2) * fallbackScale,
    }),
  };
  HTMLCanvasElement.prototype.getContext = (() =>
    context) as unknown as HTMLCanvasElement["getContext"];
});

let nextId = 0;
const seed = { makeId: () => `el_${nextId++}`, random: () => 0.5, now: 1 };

/** استیکیِ ۲۲۰ پیکسلی: موتور داخلش ۲۱۰ پیکسل جا می‌دهد، یعنی ۲۱ حرف. */
function note(text: Partial<HbElement>, container: Partial<HbElement> = {}): HbElement[] {
  const made = createSticky({ ...seed, x: 0, y: 0, authorId: "u_test" });
  return [{ ...made.container, ...container } as HbElement, { ...made.text, ...text } as HbElement];
}

function sceneOf(initial: unknown[] = []) {
  let scene = [...initial];
  const updateScene = vi.fn((payload: { elements?: unknown[]; captureUpdate?: string }) => {
    if (payload.elements) scene = [...payload.elements];
  });
  const api = {
    getSceneElementsIncludingDeleted: () => scene,
    updateScene,
  } as unknown as CanvasApi;
  const text = () =>
    (scene as { type: string; text?: string }[]).find((element) => element.type === "text")?.text;
  return { api, text, updateScene };
}

const documentOf = (elements: HbElement[]) =>
  ({ elements, assets: [], appState: {} }) as unknown as CanvasDocument;

function opened(elements: HbElement[]): string | undefined {
  const { api, text } = sceneOf();
  replaceSceneDocument(api, documentOf(elements));
  return text();
}

const SENTENCE = "این یک نوشته‌ی کمی بلندتر است که باید بشکند";
const BROKEN = "این یک نوشته‌ی کمی\nبلندتر است که باید\nبشکند";

describe("نوشته‌ای که سطرهایش درست است دست نمی‌خورد", () => {
  it("بعد از بازکردنِ بورد و برای همتا همان سطرهاست", () => {
    const elements = note({ originalText: SENTENCE, text: BROKEN });
    expect(opened(elements)).toBe(BROKEN);

    const peer = sceneOf();
    applyRemoteChangesToScene(peer.api, { upserted: elements, deleted: [], origin: "remote" });
    expect(peer.text()).toBe(BROKEN);
  });

  it("سطری که از `width`ِ خودِ نوشته پهن‌تر است ولی در استیکی جا می‌شود نمی‌شکند", () => {
    // نوشته‌ی استیکی `width`ِ ثابتِ ۱۸۸ دارد، ولی موتور آن را در ۲۱۰ می‌شکند.
    const text = "بیست حرف در یک سطرِ ۱";
    expect(text).toHaveLength(21);
    expect(opened(note({ originalText: text, text }))).toBe(text);
  });

  it("جایی که فقط موتور می‌شکند (بعد از خطِ تیره) همان‌طور می‌مانَد", () => {
    const originalText = "یک سه-چهار-پنج-شش-هفت";
    const text = "یک سه-چهار-\nپنج-شش-هفت";
    expect(opened(note({ originalText, text }))).toBe(text);
  });
});

describe("نوشته‌ای که سطرهایش درست نیست دوباره شکسته می‌شود", () => {
  it("★ یک‌سطری‌مانده‌ی قدیمی به اندازه‌ی استیکی می‌شکند", () => {
    // تا پیش از این رفع، هر جابه‌جاییِ استیکی بعد از رفرش نوشته‌ی یک‌سطری را در سند می‌نوشت.
    expect(opened(note({ originalText: SENTENCE, text: SENTENCE }))).toBe(BROKEN);
  });

  it("نوشته‌ی ادغام‌شده‌ی دو نفر در جای استیکی می‌شکند، نه در پهنای نوشته‌ی قبلی", () => {
    const merged = { originalText: "سلام دوستِ خوب", text: "سلام دوستِ", width: 100 };
    expect(opened(note({ ...merged, autoResize: true }))).toBe("سلام دوستِ خوب");
    expect(opened(note({ originalText: SENTENCE, text: "این یک نوشته‌ی", width: 100 }))).toBe(
      BROKEN,
    );
  });

  it("سطرِ تازه‌ای که همتا زده جا نمی‌افتد", () => {
    expect(opened(note({ originalText: "یک\nدو سه", text: "یک دو سه" }))).toBe("یک\nدو سه");
  });

  it("استیکی را از صحنه پیدا می‌کند وقتی فقط نوشته رسیده", () => {
    const [container, text] = note({ originalText: SENTENCE, text: "این یک" });
    const { api, text: shown } = sceneOf([container]);
    applyRemoteChangesToScene(api, { upserted: [text!], deleted: [], origin: "remote" });
    expect(shown()).toBe(BROKEN);
  });

  it.each([
    // بیضی ۳۰۰ ⇒ ۲۰۲ پیکسل · لوزی ۴۴۰ ⇒ ۲۱۰ · فلش ۳۰۰ ⇒ ۲۲۰ (کفِ ۱۱ حرف)؛ همان قاعده‌ی موتور
    ["ellipse", 300],
    ["diamond", 440],
    ["arrow", 300],
  ])("جای نوشته در %s همان جای موتور است", (type, width) => {
    const elements = note({ originalText: SENTENCE, text: "" }, { type, width } as never);
    expect(opened(elements)).toBe(BROKEN);
  });
});

describe("نوشته‌ی بیرونِ شکل", () => {
  it("متنِ آزاد هرگز نمی‌شکند، حتی اگر پهنایش یک مو کمتر ثبت شده باشد", () => {
    const free = { containerId: null, autoResize: true, width: SENTENCE.length * 10 - 0.01 };
    expect(opened(note({ ...free, originalText: SENTENCE, text: SENTENCE }))).toBe(SENTENCE);
    // نوشته‌ی همتا رسیده ولی `text` هنوز قبلی است.
    expect(opened(note({ ...free, originalText: SENTENCE, text: "این" }))).toBe(SENTENCE);
  });

  it("متنی با پهنای ثابت در همان پهنا می‌شکند", () => {
    const fixed = { containerId: null, autoResize: false, width: 210 };
    expect(opened(note({ ...fixed, originalText: SENTENCE, text: SENTENCE }))).toBe(BROKEN);
  });
});

describe("پیش از رسیدنِ فونت (فاصله و لاتین از فایلِ دیگری می‌آیند)", () => {
  afterEach(() => {
    fallbackScale = 1;
    clearMeasureCache();
    Reflect.deleteProperty(document, "fonts");
  });

  /** فونتِ جایگزین `scale` برابرِ فونتِ بوم پهن است؛ `arrive` فونتِ بوم را می‌رساند. */
  function fontOnItsWay(scale: number) {
    fallbackScale = scale;
    // وگرنه پهناهای درستِ تست‌های قبلی از کش می‌آیند و هیچ‌کدام از این‌ها چیزی را نمی‌سنجد.
    clearMeasureCache();
    let done = () => {};
    const loading = new Promise<void>((resolve) => (done = resolve));
    const load = vi.fn(() => loading);
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { check: () => fallbackScale === 1, load },
    });
    const arrive = async () => {
      fallbackScale = 1;
      done();
      await loading;
      await Promise.resolve();
    };
    return { arrive, load };
  }

  it("نوشته‌ی سالم با فونتِ جایگزینِ پهن‌تر به هم نمی‌ریزد و دوباره نوشته نمی‌شود", async () => {
    const { arrive } = fontOnItsWay(1.5);
    const { api, text, updateScene } = sceneOf();
    replaceSceneDocument(api, documentOf(note({ originalText: SENTENCE, text: BROKEN })));
    expect(text()).toBe(BROKEN);
    await arrive();
    expect(text()).toBe(BROKEN);
    expect(updateScene).toHaveBeenCalledTimes(1);
  });

  it("★ یک‌سطری‌مانده‌ی قدیمی وقتی فونت رسید با پهنای درست می‌شکند، بدونِ ورودیِ undo", async () => {
    const { arrive, load } = fontOnItsWay(0.8);
    const { api, text, updateScene } = sceneOf();
    const damaged = note({ originalText: SENTENCE, text: SENTENCE });
    replaceSceneDocument(api, documentOf(damaged));
    applyRemoteChangesToScene(api, { upserted: damaged, deleted: [], origin: "remote" });
    expect(load).toHaveBeenCalledTimes(1);
    await arrive();
    expect(text()).toBe(BROKEN);
    expect(updateScene.mock.lastCall?.[0].captureUpdate).toBe("NEVER");
  });

  it("نوشته‌ی ادغام‌شده همان لحظه دیده می‌شود و بعد سطرهایش درست می‌شود", async () => {
    const { arrive } = fontOnItsWay(0.8);
    const { api, text } = sceneOf();
    replaceSceneDocument(api, documentOf(note({ originalText: SENTENCE, text: "این یک" })));
    expect(text()?.replaceAll("\n", " ")).toBe(SENTENCE);
    await arrive();
    expect(text()).toBe(BROKEN);
  });
});

it("نامِ فونت همان نامِ `canvas-core` است", () => {
  expect(FONT_NAME).toBe(HB_FONT_NAME);
});
