import type { ExportBoardOptions } from "@hamboom/canvas-core/export";

/** اندازه‌گیری شد: تصویرِ بوردِ معمولی ~۲۰ میلی‌ثانیه و بوردِ ۵۰۰۰ عنصری ~۱۰۰ می‌بَرد، پس بوردِ بزرگ استثنا لازم ندارد. */
const SETTLE_MS = 2_000;

export type PreviewScene = Pick<ExportBoardOptions, "elements" | "files">;

export interface PreviewWatchOptions {
  /** «صحنه عوض شد»، چه با دستِ همین کاربر چه با همکار. */
  subscribe: (listener: () => void) => () => void;
  /** صحنه‌ی همین لحظه؛ تا آخرِ `stop` باید زنده باشد. */
  read: () => PreviewScene;
  render: (scene: PreviewScene) => Promise<string>;
  /** `null` یعنی بورد خالی شده و تصویرش باید برود. */
  save: (image: string | null) => void;
}

/**
 * تصویرِ کارتِ بورد را تازه نگه می‌دارد: وقتی کار آرام گرفت، وقتی تب پنهان شد، و هنگامِ بیرون‌رفتن از بورد.
 *
 * @returns پایانِ کار؛ اگر چیزی هنوز ثبت نشده باشد همان لحظه ثبتش می‌کند.
 */
export function watchBoardPreview({
  subscribe,
  read,
  render,
  save,
}: PreviewWatchOptions): () => void {
  let dirty = false;
  let hadContent = false;
  /** شماره‌ی آخرین صحنه‌ای که دیده شد؛ تصویرِ صحنه‌ی قدیمی‌تر اگر دیر برسد دور انداخته می‌شود. */
  let latest = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const capture = (): void => {
    clearTimeout(timer);
    if (!dirty) return;
    dirty = false;
    const mine = ++latest;
    const scene = read();
    if (scene.elements.length === 0) {
      // بوردِ خالیِ لحظه‌ی باز شدن یعنی «هنوز نرسیده»، نه «خالی است».
      if (hadContent) save(null);
      return;
    }
    hadContent = true;
    render(scene).then(
      (image) => {
        if (mine === latest) save(image);
      },
      (cause: unknown) => console.warn("HB_PREVIEW", cause),
    );
  };

  const offScene = subscribe(() => {
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(capture, SETTLE_MS);
  });
  const onVisibility = (): void => {
    if (document.visibilityState === "hidden") capture();
  };
  document.addEventListener("visibilitychange", onVisibility);

  return () => {
    offScene();
    document.removeEventListener("visibilitychange", onVisibility);
    capture();
  };
}
