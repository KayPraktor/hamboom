import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSceneSignal } from "./scene-signal.ts";
import { watchBoardPreview, type PreviewScene } from "./watch-board-preview.ts";

const scene = (count: number, tag = "a"): PreviewScene =>
  ({
    elements: Array.from({ length: count }, (_, i) => ({ id: `${tag}${i}` })),
    files: {},
  }) as unknown as PreviewScene;

function start(initial = scene(0)) {
  const signal = createSceneSignal();
  let current = initial;
  const render = vi.fn((s: PreviewScene) => Promise.resolve(`image:${s.elements.length}`));
  const save = vi.fn();
  const stop = watchBoardPreview({
    subscribe: signal.subscribe,
    read: () => current,
    render,
    save,
  });
  return {
    render,
    save,
    stop,
    change: (next: PreviewScene) => {
      current = next;
      signal.notify();
    },
  };
}

function setHidden(hidden: boolean) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(hidden ? "hidden" : "visible");
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("تازه‌کردنِ تصویرِ بورد", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("وقتی کار آرام گرفت یک بار، نه با هر تغییر", async () => {
    const { change, render, save } = start();
    for (let i = 1; i <= 5; i++) {
      change(scene(i));
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(render).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(render).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledExactlyOnceWith("image:5");
  });

  it("با بیرون‌رفتن از بورد منتظرِ آرام‌شدن نمی‌مانَد", async () => {
    const { change, save, stop } = start();
    change(scene(3));
    stop();
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledExactlyOnceWith("image:3");
  });

  it("با پنهان‌شدنِ تب هم همین‌طور", async () => {
    const { change, save } = start();
    change(scene(2));
    setHidden(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledExactlyOnceWith("image:2");
  });

  it("بی‌تغییر، بیرون‌رفتن و پنهان‌شدن هیچ کاری نمی‌کنند", async () => {
    const { change, render, stop } = start();
    change(scene(1));
    await vi.advanceTimersByTimeAsync(2_000);
    setHidden(true);
    stop();
    await vi.runAllTimersAsync();
    expect(render).toHaveBeenCalledOnce();
  });

  it("بوردی که خالی شد تصویرش پاک می‌شود؛ بوردی که هنوز نرسیده نه", async () => {
    const { change, save, render } = start();
    change(scene(0)); // سندِ محلی خالی است و محتوای سرور در راه
    await vi.advanceTimersByTimeAsync(2_000);
    expect(save).not.toHaveBeenCalled();

    change(scene(1));
    await vi.advanceTimersByTimeAsync(2_000);
    change(scene(0));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(save.mock.calls).toEqual([["image:1"], [null]]);
    expect(render).toHaveBeenCalledOnce();
  });

  it("تصویرِ دیررسیده جای تازه‌تر را نمی‌گیرد", async () => {
    const { change, render, save } = start();
    let finishFirst = (_: string): void => {};
    render.mockImplementationOnce(() => new Promise((resolve) => (finishFirst = resolve)));
    change(scene(1));
    await vi.advanceTimersByTimeAsync(2_000);
    change(scene(2));
    await vi.advanceTimersByTimeAsync(2_000);
    finishFirst("image:old");
    await vi.advanceTimersByTimeAsync(0);
    expect(save.mock.calls).toEqual([["image:2"]]);
  });

  it("تصویری که ساخته نشد بورد را از کار نمی‌اندازد و بارِ بعد دوباره امتحان می‌شود", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { change, render, save } = start();
    render.mockRejectedValueOnce(new Error("حافظه"));
    change(scene(1));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(warn).toHaveBeenCalledOnce();
    change(scene(2));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(save).toHaveBeenCalledExactlyOnceWith("image:2");
  });
});
