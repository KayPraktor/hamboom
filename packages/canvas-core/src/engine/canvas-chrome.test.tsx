import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { act, createEvent, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { toExcalidraw } from "../elements/mapping";
import { createPolygon } from "../elements/polygon";
import { configureExcalidrawAssetPath } from "./asset-path";
import { HamboomCanvas } from "./HamboomCanvas";

/**
 * `hideNativeUI` در **هر دو** چیدمانِ موتور.
 *
 * موتور برای صفحه‌ی باریک رابطِ جدایی می‌سازد، نه همان رابط با اندازه‌ی کوچک‌تر. قاعده‌ی CSS فقط چیدمانِ دسکتاپ را می‌شناخت، پس
 * روی گوشی منوی انگلیسیِ موتور دیده می‌شد و «Reset the canvas»ش کلِ بورد را پاک و ذخیره می‌کرد.
 *
 * این‌جا خودِ موتور سوار می‌شود و خودِ `canvas-chrome.css` اعمال می‌شود، تا ارتقایی که کلاس‌ها را عوض کند هم قرمز شود. jsdom پیکسل و
 * اندازه ندارد، ولی `display: none` را درست حساب می‌کند.
 */
const CHROME_CSS = readFileSync(resolve(process.cwd(), "src/engine/canvas-chrome.css"), "utf8");

const LAYOUTS = [
  { name: "گوشی", width: 375, height: 812 },
  { name: "گوشیِ خوابیده", width: 812, height: 375 },
  { name: "دسکتاپ", width: 1280, height: 800 },
];

let style: HTMLStyleElement;

beforeEach(() => {
  configureExcalidrawAssetPath("/excalidraw-assets/");
  style = document.head.appendChild(document.createElement("style"));
  style.textContent = CHROME_CSS;

  // چهار چیزی که موتور هنگامِ سوارشدن می‌خواهد و jsdom ندارد.
  vi.stubGlobal("Path2D", class {});
  vi.stubGlobal(
    "FontFace",
    class {
      load() {
        return Promise.resolve(this);
      }
    },
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: {
      ready: Promise.resolve(),
      load: () => Promise.resolve([]),
      check: () => true,
      has: () => true,
      add: () => undefined,
    },
  });
});

afterEach(() => {
  style.remove();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "fonts");
  delete window.EXCALIDRAW_ASSET_PATH;
});

/** بوم را در این اندازه سوار می‌کند و کنترل‌های خودِ موتور را می‌دهد. */
async function engineControls(
  { width, height }: { width: number; height: number },
  props: { hideNativeUI?: boolean; viewModeEnabled?: boolean },
): Promise<HTMLElement[]> {
  // موتور چیدمان را از همین اندازه انتخاب می‌کند.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, width, height),
  );
  const { container } = render(<HamboomCanvas {...props} />);
  const controls = () => [...container.querySelectorAll<HTMLElement>("button, label, a")];
  await waitFor(() => expect(controls()).not.toHaveLength(0));
  return controls();
}

const isShown = (element: HTMLElement): boolean => {
  for (let at: HTMLElement | null = element; at !== null; at = at.parentElement) {
    if (getComputedStyle(at).display === "none") return false;
  }
  return true;
};

describe.each(LAYOUTS)("رابطِ خودِ موتور — $name", (layout) => {
  it("با `hideNativeUI` هیچ کنترلی از آن دیده نمی‌شود", async () => {
    const shown = (await engineControls(layout, { hideNativeUI: true })).filter(isShown);
    expect(shown.map((control) => control.className)).toEqual([]);
  });

  it("برای بیننده هم همین‌طور", async () => {
    const props = { hideNativeUI: true, viewModeEnabled: true };
    const shown = (await engineControls(layout, props)).filter(isShown);
    expect(shown.map((control) => control.className)).toEqual([]);
  });

  it("کنترلِ مثبت: بدونِ آن دیده می‌شود", async () => {
    expect((await engineControls(layout, {})).filter(isShown)).not.toHaveLength(0);
  });
});

/** بوم را سوار می‌کند و صبر می‌کند تا موتور آماده شود. */
async function mount(props: { hideNativeUI?: boolean; transparent?: boolean }) {
  let api: ExcalidrawImperativeAPI | undefined;
  const { container } = render(<HamboomCanvas {...props} onReady={(ready) => (api = ready)} />);
  const canvas = await waitFor(() => {
    const found = container.querySelector<HTMLElement>("canvas.interactive");
    if (!found || !api || api.getAppState().isLoading) throw new Error("موتور هنوز آماده نیست");
    return found;
  });
  return { canvas, engine: api as unknown as ExcalidrawImperativeAPI, container };
}

function select(engine: ExcalidrawImperativeAPI, element: { id: string }) {
  act(() =>
    engine.updateScene({
      elements: [element] as never,
      appState: { selectedElementIds: { [element.id]: true } },
      captureUpdate: "IMMEDIATELY",
    }),
  );
}

it("★ رندرِ دوباره‌ی صفحه موتور را دوباره رندر نمی‌کند", async () => {
  // صفحه‌ای که با هر `onChange` چیزی را نشان می‌دهد؛ اگر هر رندرش propِ تازه به موتور بدهد، یک حلقه‌ی بی‌پایان است.
  const changed = vi.fn();
  let engine: ExcalidrawImperativeAPI | undefined;
  const onReady = (api: ExcalidrawImperativeAPI) => (engine = api);
  const { rerender } = render(<HamboomCanvas onReady={onReady} />);
  await waitFor(() => expect(engine?.getAppState().isLoading).toBe(false));
  engine!.onChange(changed);
  rerender(<HamboomCanvas onReady={onReady} />);
  expect(changed).not.toHaveBeenCalled();
});

it("★ شکلی که کاربر می‌کشد خطِ صاف دارد، نه خطِ لرزانِ موتور", async () => {
  const { engine } = await mount({});
  expect(engine.getAppState().currentItemRoughness).toBe(0);
});

describe("پس‌زمینه‌ی بوم", () => {
  const background = async (props: { transparent?: boolean }) =>
    (await mount(props)).engine.getAppState().viewBackgroundColor;

  it("سفید است، مگر آنکه صفحه پس‌زمینه‌ی خودش را داشته باشد", async () => {
    expect(await background({})).toBe("#ffffff");
    expect(await background({ transparent: true })).toBe("transparent");
  });
});

/**
 * شبکه‌ی خودِ موتور فقط نقش نیست: هر چیزی را هنگامِ کشیدن روی خانه‌های بیست‌تایی می‌پراند. وقتی رابط مالِ ماست، میانبرِ پنهانش هم
 * نباید آن را روشن کند.
 */
describe("شبکه‌ی خودِ موتور", () => {
  const press = async (props: { hideNativeUI?: boolean }) => {
    const { canvas, engine } = await mount(props);
    fireEvent.keyDown(canvas, { key: "'", code: "Quote", ctrlKey: true });
    const { gridModeEnabled, objectsSnapModeEnabled } = engine.getAppState();
    return { grid: gridModeEnabled, snap: objectsSnapModeEnabled };
  };

  it("با `hideNativeUI` با `Ctrl+'` روشن نمی‌شود، و هم‌ترازی هم روشن می‌مانَد", async () => {
    expect(await press({ hideNativeUI: true })).toEqual({ grid: false, snap: true });
  });

  it("کنترلِ مثبت: بدونِ آن هر دو عوض می‌شوند", async () => {
    expect(await press({})).toEqual({ grid: true, snap: false });
  });
});

/**
 * فریمی که کاربر با ابزارِ موتور می‌کشد بی‌نام است و موتور بالایش «Frame» می‌نویسد. نام باید در خودِ عنصر بنشیند، چون برچسب را موتور
 * می‌کشد و همکار، خروجی و پنلِ خروجی هم همان را می‌خوانند.
 */
describe("نامِ فریم", () => {
  const draw = (engine: ExcalidrawImperativeAPI, name: string | null) => {
    const [frame] = convertToExcalidrawElements([{ type: "frame", children: [], name }] as never);
    select(engine, { ...frame!, name } as never);
  };
  const nameOf = (engine: ExcalidrawImperativeAPI) =>
    (engine.getSceneElements()[0] as unknown as { name: string | null }).name;

  it("★ فریمِ تازه نامِ فارسی می‌گیرد، و پیش از آنکه شنونده‌ی صحنه آن را بخواند", async () => {
    const { engine } = await mount({});
    const heard: unknown[] = [];
    engine.onChange((elements) => heard.push((elements[0] as { name?: unknown }).name));
    draw(engine, null);
    expect(nameOf(engine)).toBe("فریم");
    expect(new Set(heard)).toEqual(new Set(["فریم"]));
  });

  it("★ همان عنصر عوض می‌شود، نه یک نسخه‌ی تازه — موتور وسطِ کشیدن به آن اشاره دارد", async () => {
    const { engine } = await mount({});
    const [frame] = convertToExcalidrawElements([{ type: "frame", children: [] }] as never);
    const { version } = frame!;
    select(engine, frame!);
    expect(engine.getSceneElements()[0]).toBe(frame);
    expect(frame!.version).toBeGreaterThan(version);
  });

  it("نامی که کاربر گذاشته، و نامی که هنوز دارد نوشته می‌شود، دست نمی‌خورد", async () => {
    const { engine } = await mount({});
    for (const name of ["ایده‌ها", ""]) {
      draw(engine, name);
      expect(nameOf(engine)).toBe(name);
    }
  });

  /**
   * `Escape` در خودِ موتور کادرِ نام را باز می‌گذاشت، و تا وقتی باز بود هیچ‌چیزِ بورد با کشیدن جابه‌جا نمی‌شد. فوکوس هم باید به بوم
   * برگردد، وگرنه میان‌برهای بعدی به موتور نمی‌رسند.
   */
  it.each([{ hideNativeUI: true }, {}])(
    "★ `Escape` نام‌گذاری را تمام می‌کند و نامِ نوشته‌شده می‌مانَد — %o",
    async (props) => {
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, 0, 1280, 800),
      );
      const { engine, container } = await mount(props);
      draw(engine, "فریم");
      const label = container.querySelector("[id*='-frame-name-']")!;
      fireEvent.doubleClick(label);
      const box = label.querySelector("input")!;
      expect(box).toBe(document.activeElement);
      fireEvent.change(box, { target: { value: "ایده‌ها" } });
      fireEvent.keyDown(box, { key: "Escape" });

      expect(label.querySelector("input")).toBeNull();
      expect(engine.getAppState().editingFrame).toBeNull();
      expect(nameOf(engine)).toBe("ایده‌ها");
      expect(document.activeElement).toBe(container.querySelector(".excalidraw-container"));
    },
  );
});

/**
 * شکلِ چندضلعی برای موتور یک خطِ بسته است، و موتور برای خط دستگیره‌ی نقطه‌به‌نقطه می‌گذارد؛ با یکی از آن‌ها گوشه‌ی مثلث از بقیه جدا
 * می‌شد. برای کاربر این یک شکل است، پس فقط کادر و دستگیره‌های اندازه را دارد.
 */
describe("نقطه‌های چندضلعی", () => {
  const author = { authorId: "u_1", strokeColor: "#1e1e1e" };

  it("با Ctrl+Enter باز نمی‌شوند", async () => {
    const { canvas, engine } = await mount({});
    const box = { x: 0, y: 0, width: 100, height: 80 };
    select(
      engine,
      toExcalidraw(createPolygon({ polygon: "triangle", ...box, ...author })) as never,
    );
    fireEvent.keyDown(canvas, { key: "Enter", ctrlKey: true });
    expect(engine.getAppState().editingLinearElement).toBeNull();
    expect(engine.getAppState().selectedLinearElement).toBeNull();
  });

  it("کنترلِ مثبت: خطِ ساده همچنان نقطه‌به‌نقطه ویرایش می‌شود", async () => {
    const { canvas, engine } = await mount({});
    const [line] = convertToExcalidrawElements([
      { type: "line", x: 0, y: 0, width: 100, height: 50 },
    ]);
    select(engine, line!);
    fireEvent.keyDown(canvas, { key: "Enter", ctrlKey: true });
    expect(engine.getAppState().editingLinearElement?.elementId).toBe(line!.id);
  });
});

/**
 * `Ctrl+Delete` و `Ctrl+Backspace` در موتور پنجره‌ی انگلیسیِ «Clear canvas» را باز می‌کنند، با دکمه‌ی تاییدِ از پیش انتخاب‌شده؛ یعنی یک
 * `Enter` کلِ بورد را پاک می‌کرد. `UIOptions.canvasActions.clearCanvas` جلویش را نمی‌گیرد، چون موتور این کلید را بی‌پرس‌وجو می‌گیرد.
 */
describe("میانبرِ پاک‌کردنِ کلِ بورد", () => {
  /** بوم را با یک شکلِ انتخاب‌شده سوار می‌کند. */
  async function mountWithSelectedShape(props: { hideNativeUI?: boolean }) {
    const mounted = await mount(props);
    const [shape] = convertToExcalidrawElements([
      { type: "rectangle", x: 0, y: 0, width: 100, height: 100 },
    ]);
    if (!shape) throw new Error("شکل ساخته نشد");
    select(mounted.engine, shape);
    return mounted;
  }

  const dialogs = () => document.querySelectorAll<HTMLElement>('[role="dialog"]');

  // موتور باز بودنِ این پنجره را بیرون از کامپوننت نگه می‌دارد، پس بی‌این بستن به تستِ بعدی نشت می‌کند.
  afterEach(() => {
    const cancel = dialogs()[0]?.querySelector<HTMLElement>(
      ".Dialog__action-button:not(.Dialog__action-button--danger)",
    );
    if (cancel) fireEvent.click(cancel);
    expect(dialogs()).toHaveLength(0);
  });

  it.each(["Delete", "Backspace"])(
    "با `hideNativeUI` هیچ پنجره‌ای باز نمی‌کند — Ctrl+%s",
    async (key) => {
      const { canvas, engine } = await mountWithSelectedShape({ hideNativeUI: true });
      fireEvent.keyDown(canvas, { key, ctrlKey: true });
      expect(dialogs()).toHaveLength(0);
      expect(engine.getSceneElements()).toHaveLength(1);
    },
  );

  it("کنترلِ مثبت: بدونِ آن پنجره‌ی موتور باز می‌شود", async () => {
    const { canvas } = await mountWithSelectedShape({});
    fireEvent.keyDown(canvas, { key: "Delete", ctrlKey: true });
    expect(dialogs()).toHaveLength(1);
  });

  it("خودِ `Delete` همچنان عنصرِ انتخاب‌شده را پاک می‌کند", async () => {
    const { canvas, engine } = await mountWithSelectedShape({ hideNativeUI: true });
    fireEvent.keyDown(canvas, { key: "Delete" });
    expect(engine.getSceneElements()).toHaveLength(0);
  });

  it("پاک‌کردنِ یک کلمه هنگامِ نوشتن دستِ مرورگر می‌مانَد", async () => {
    const { container } = await mountWithSelectedShape({ hideNativeUI: true });
    const editor = document.createElement("textarea");
    container.querySelector(".excalidraw")?.append(editor);
    const press = createEvent.keyDown(editor, { key: "Backspace", ctrlKey: true });
    fireEvent(editor, press);
    expect(press.defaultPrevented).toBe(false);
  });
});
