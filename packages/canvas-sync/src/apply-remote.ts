import {
  clearMeasureCache,
  commitSystemUpdate,
  createFontString,
  measureLineWidth,
  toExcalidraw,
  wrapTextGreedy,
  type HamboomCanvasProps,
} from "@hamboom/canvas-core";
import type { CanvasDocument, ElementChangeSet } from "@hamboom/canvas-core/sync";
import type { HbAsset, HbElement } from "@hamboom/shared-types";

/**
 * نوشتنِ تغییرِ **remote** روی صحنه — ★ همیشه با `captureUpdate: "NEVER"`.
 *
 * ── چرا این فایل جدا است ──────────────────────────────────────────────
 *
 * یک قاعده‌ی ESLintِ **باریک** فقط روی همین فایل اعمال می‌شود
 * (`hamboom/remote-writes-never`): `commitGesture` و هر `captureUpdate`ی جز
 * `"NEVER"` اینجا خطای لینت‌اند. جداکردنِ فایل تنها راهی است که آن قاعده بدونِ
 * مثبتِ کاذب روی مسیرِ **محلی** (که `IMMEDIATELY` می‌خواهد) قابلِ اعمال است.
 *
 * ── چرا `NEVER` ───────────────────────────────────────────────────────
 *
 * [ADR-026](../../../ARCHITECTURE_DECISIONS.md#adr-026): تغییری که از کاربرِ دیگر
 * می‌رسد نباید ورودیِ undo بسازد. با `IMMEDIATELY` کارِ آن کاربر در undo stackِ
 * **محلی** می‌نشیند و `Ctrl+Z` این کاربر کارِ او را برمی‌گرداند — همان چیزی که
 * [ADR-012](../../../ARCHITECTURE_DECISIONS.md#adr-012) منع کرده. باگ **بی‌صدا**
 * است: نه خطا می‌دهد، نه در تستِ واحد دیده می‌شود.
 *
 * ⚠️ این **سدِ دوم** است، نه تنها سد. `trackedOrigins` (گام ۳٫۴) تاریخچه‌ی
 * **Yjs** را محافظت می‌کند و این یکی تاریخچه‌ی **موتورِ رندر** را. سنجیده شد در
 * گام ۱٫۴ که هیچ‌کدام جایگزینِ دیگری نیست.
 */

/** دسته‌ی امریِ موتور — از قراردادِ خودِ `HamboomCanvas` گرفته می‌شود، نه از Excalidraw. */
export type CanvasApi = Parameters<NonNullable<HamboomCanvasProps["onReady"]>>[0];

type SceneElement = ReturnType<CanvasApi["getSceneElementsIncludingDeleted"]>[number];

/**
 * ترتیبِ آرایه با `index` هم‌راستا نگه داشته می‌شود.
 *
 * `index` یک fractional indexِ **رشته‌ای** است و z-order را تعیین می‌کند، ولی
 * موتور هم به ترتیبِ خودِ آرایه نگاه می‌کند. اگر این دو با هم نخوانند، عنصرِ
 * تازه‌رسیده‌ی همتا تا اولین بازچینش روی همه‌چیز می‌نشیند. مرتب‌سازی همان
 * قراردادی است که `readDocument` هم دارد.
 */
function byIndex(a: SceneElement, b: SceneElement): number {
  const left = String(a.index ?? "");
  const right = String(b.index ?? "");
  if (left !== right) return left < right ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** ظرفِ یک نوشته، از سند یا از صحنه. */
type FindContainer = (id: string) => { type: string; width: number } | undefined;

/**
 * ★★ بازمحاسبه‌ی `text` از `originalText` — نیمه‌ی دومِ
 * [ADR-034](../../../ARCHITECTURE_DECISIONS.md#adr-034).
 *
 * فقط `originalText` در سند CRDT است؛ `text` نسخه‌ی **wrap‌شده**ی مشتق از آن.
 * گام ۱٫۳ سنجید که `text`ِ emit‌شده‌ی **هر دو** کلاینت بعد از ادغام غلط است، پس
 * ADR گفت باید بازمحاسبه شود — و این تنها جایی است که می‌شود: بعد از ادغام،
 * روی کلاینتی که قرار است نشانش بدهد.
 *
 * ⚠️ در گام ۳٫۳ معلوم شد بدونِ این، **تغییرِ متنِ همتا اصلاً روی بوم دیده
 * نمی‌شود**: سند درست ادغام می‌شد ولی صحنه همان `text`ِ قدیمی را نگه می‌داشت.
 * تستِ [`e2e/text-latency.spec.ts`](../e2e/text-latency.spec.ts) دقیقاً همین را
 * گرفت.
 *
 * از `wrapTextGreedy` و `measureLineWidth`ِ **خودِ M1** استفاده می‌کند، نه یک
 * الگوریتمِ دوم (ADR-024).
 *
 * ★ **سطرهایی که موتورِ نویسنده شکسته، اگر درست باشند دست نمی‌خورند.** شکستنِ
 * دوباره همان سطرها را نمی‌دهد: موتور بعد از خطِ تیره هم می‌شکند، و پهنای یک سطر
 * در دو دستگاه یک مو فرق دارد. بازمحاسبه فقط برای `text`ی است که عقب مانده
 * (ادغام) یا سطرش از جایش بیرون می‌زند.
 *
 * ⚠️ دومی فقط احتیاط نیست: تا ۱۴۰۵/۱۰/۰۷ اینجا **عددِ** `fontFamily` به‌جای نامش
 * به canvas می‌رفت (`"20px 5"`). مرورگر چنین فونتی را **بی‌صدا** نادیده می‌گیرد و
 * با ۱۰ پیکسل می‌سنجد، پس نوشته‌ی چندسطری بعد از رفرش یک سطرِ بریده می‌شد و با
 * اولین جابه‌جایی همان‌طور در سند می‌نشست. آن بوردها هم اینجا درست می‌شوند.
 *
 * ⚠️ لحظه‌ی بازشدنِ بورد هنوز نمی‌شود درباره‌ی پهنا قضاوت کرد:
 * [`refitWhenFontArrives`](#).
 */
function withRecomputedText(element: HbElement, findContainer: FindContainer): HbElement {
  if (element.type !== "text") return element;
  const { originalText, fontSize, width, containerId, autoResize } = element;
  if (typeof originalText !== "string") return element;
  // متنِ آزاد ظرفی ندارد که در آن بشکند؛ پهنایش همان پهنای خودش است.
  if (containerId === null && autoResize) {
    return element.text === originalText ? element : { ...element, text: originalText };
  }

  const container = containerId === null ? undefined : findContainer(containerId);
  const room = container ? labelRoom(container, fontSize) : width;
  if (room <= 0) return element;

  const measure = (line: string, size: number): number =>
    measureLineWidth(line, createFontString(size, FONT_NAME));
  // اگر canvas در دسترس نباشد `NaN` برمی‌گردد (عمدیِ M1) — آن‌وقت wrap بی‌معنی
  // است و بهتر است `text` دست‌نخورده بماند تا اینکه با عرضِ غلط شکسته شود.
  if (Number.isNaN(measure("م", fontSize))) return element;

  const fits = (line: string): boolean => measure(line, fontSize) <= room * DEVICE_SLACK;
  if (
    isWrapOf(element.text, originalText) &&
    (!isFontReady() || element.text.split("\n").every(fits))
  ) {
    return element;
  }

  return { ...element, text: wrapTextGreedy(originalText, room, fontSize, measure).join("\n") };
}

/**
 * نامِ فونتِ نوشته‌های بوم — همان `HB_FONT_NAME`ِ `canvas-core` که از آن پکیج export
 * نشده. تستِ همین فایل برابری‌شان را نگه می‌دارد.
 */
export const FONT_NAME = "Excalifont";

/** یک حرفِ فارسی، فاصله، و یک حرفِ لاتین — هر دو فایلی که نوشته‌ی فارسی لازم دارد. */
const FONT_SAMPLE = "ب a";

/** در jsdom فونتی نیست که منتظرش بمانیم. */
function isFontReady(): boolean {
  const fonts = document.fonts as FontFaceSet | undefined;
  return fonts?.check(`20px ${FONT_NAME}`, FONT_SAMPLE) ?? true;
}

const waitingForFont = new WeakSet<CanvasApi>();

/**
 * سطرها را وقتی فونت رسید یک بار دیگر می‌سنجد.
 *
 * بوم تا آمدنِ حرف‌های فارسی صبر می‌کند، ولی لاتین — و **فاصله** — در فایلِ دیگری
 * از همان فونت است که موتور تازه بعد از بالا آمدن می‌آورد. سندِ بورد پیش از آن
 * می‌رسد و با فونتِ جایگزین هر فاصله ۳ پیکسل باریک‌تر سنجیده می‌شد (نوشته‌ی ۲۰
 * پیکسلی، Chromium): سه سطر دو سطر می‌شد.
 */
function refitWhenFontArrives(api: CanvasApi): void {
  if (typeof document === "undefined" || isFontReady() || waitingForFont.has(api)) return;
  waitingForFont.add(api);
  void document.fonts
    .load(`20px ${FONT_NAME}`, FONT_SAMPLE)
    .then(() => {
      clearMeasureCache(); // پهناهای فونتِ جایگزین
      const scene = api.getSceneElementsIncludingDeleted();
      const byId = new Map(scene.map((element) => [element.id, element]));
      const refitted = scene.map(
        (element) =>
          withRecomputedText(element as unknown as HbElement, (id) =>
            byId.get(id),
          ) as unknown as SceneElement,
      );
      if (refitted.some((element, at) => element !== scene[at])) commitSystemUpdate(api, refitted);
    })
    // فونت نرسید (قطعیِ شبکه): سطرهای ثبت‌شده همان‌طور که هستند می‌مانند.
    .catch(() => undefined)
    .finally(() => waitingForFont.delete(api));
}

/** سطری که روی دستگاهِ نویسنده جا شده، روی این یکی هم جا شده حساب می‌شود. */
const DEVICE_SLACK = 1.02;

/**
 * جای نوشته داخلِ ظرفش — همان `getBoundTextMaxWidth`ِ موتور، که بیرونش
 * export نشده.
 *
 * `width`ِ خودِ نوشته جایش را نمی‌گوید: یا پهنای بلندترین سطرِ **فعلی** است، یا
 * عددِ ثابتِ لحظه‌ی ساخت (استیکی: ۱۸۸، در حالی که موتور در ۲۱۰ می‌شکند).
 */
function labelRoom({ type, width }: { type: string; width: number }, fontSize: number): number {
  const padding = 10;
  if (type === "arrow") return Math.max(width * 0.7, fontSize * 11);
  if (type === "ellipse") return Math.round((width / 2) * Math.SQRT2) - padding;
  if (type === "diamond") return Math.round(width / 2) - padding;
  return width - padding;
}

/** آیا `text` همان `originalText` است که فقط شکسته شده؟ فاصله‌ی سرِ شکستگی حذف می‌شود. */
function isWrapOf(text: string, originalText: string): boolean {
  let at = 0;
  for (const line of text.split("\n")) {
    if (!originalText.startsWith(line, at)) return false;
    at += line.length;
    while (originalText[at] === " ") at += 1;
    if (originalText[at] === "\n") at += 1;
  }
  return at >= originalText.length;
}

/**
 * ادغامِ یک `ElementChangeSet`ِ remote در صحنه‌ی فعلی.
 *
 * ⚠️ **از عناصرِ شاملِ حذف‌شده شروع می‌کند.** `getSceneElements()` حذف‌شده‌ها را
 * فیلتر می‌کند؛ اگر مبنا آن بود، هر تغییرِ remote عناصرِ حذفِ نرم‌شده را از صحنه
 * می‌انداخت و undoِ حذفِ همتا چیزی برای برگرداندن نداشت.
 */
export function applyRemoteChangesToScene(api: CanvasApi, changes: ElementChangeSet): void {
  const merged = new Map<string, SceneElement>();
  for (const element of api.getSceneElementsIncludingDeleted()) merged.set(element.id, element);

  const incoming = new Map(changes.upserted.map((element) => [element.id, element]));
  const findContainer: FindContainer = (id) => incoming.get(id) ?? merged.get(id);
  for (const element of changes.upserted) {
    merged.set(
      element.id,
      toExcalidraw(withRecomputedText(element, findContainer)) as unknown as SceneElement,
    );
  }
  for (const id of changes.deleted) {
    const existing = merged.get(id);
    // حذفِ **نرم** — عنصر می‌مانَد تا undo و CRDT چیزی برای برگرداندن داشته باشند.
    if (existing) merged.set(id, { ...existing, isDeleted: true });
  }

  commitSystemUpdate(api, [...merged.values()].sort(byIndex));
  refitWhenFontArrives(api);
}

/**
 * جایگزینیِ کاملِ صحنه — بارگذاریِ اولیه یا بازگردانیِ نسخه.
 *
 * ★ این هم `NEVER` است و نه `IMMEDIATELY`: بارگذاریِ بورد کارِ کاربر نیست. اگر
 * ورودیِ undo می‌ساخت، اولین `Ctrl+Z`ِ کاربر **کلِ بورد را پاک می‌کرد**.
 *
 * ⚠️ `appState` عمداً هنوز اعمال نمی‌شود — به نوشتنِ appStateِ موتور نیاز دارد
 * (کارِ گام ۳٫۷). `assets` از گام ۳٫۶ با [`registerSceneAssets`](#) ثبت می‌شود.
 */
export function replaceSceneDocument(api: CanvasApi, document: CanvasDocument): void {
  const byId = new Map(document.elements.map((element) => [element.id, element]));
  const elements = document.elements.map(
    (element) =>
      toExcalidraw(withRecomputedText(element, (id) => byId.get(id))) as unknown as SceneElement,
  );
  commitSystemUpdate(api, [...elements].sort(byIndex));
  refitWhenFontArrives(api);
}

// ─────────────────────────────────────────────────────────────
// دارایی — گام ۳٫۶
// ─────────────────────────────────────────────────────────────

/** همان `resolve`ِ [`AssetTransport`](./assets.ts)، به‌صورت حداقلی. */
export interface AssetResolver {
  resolve(fileId: string): Promise<string>;
}

type EngineFiles = Record<string, unknown> | null | undefined;

/**
 * ★★ ثبتِ **بایت‌های** داراییِ رسیده در موتور.
 *
 * ── چرا این کار لازم است ──────────────────────────────────────────────
 *
 * سند فقط **متادیتا** دارد (P4، [PLAN بخش ۷٫۱](../../../PLAN.md))، و عنصرِ تصویر
 * فقط یک `fileId` است. پس نوشتنِ عنصرِ همتا روی صحنه به‌تنهایی یک **قابِ خالی**
 * می‌سازد: موتور فایلی به آن نام نمی‌شناسد. قراردادِ M1 هیچ متدی برای «این فایل
 * را ثبت کن» ندارد، و تنها راهش همین است — `assets`ِ خودِ `ElementChangeSet`،
 * به‌علاوه‌ی یک resolver که URL می‌دهد.
 *
 * ⚠️ **خطای یک دارایی نباید کلِ دسته را بیندازد.** قراردادِ `AssetTransport`
 * می‌گوید `resolve` هرگز reject نمی‌کند؛ اگر پیاده‌سازی‌ای آن را بشکند، اینجا
 * همان یک فایل رد می‌شود و بقیه ثبت می‌شوند. کانالِ خطای مخصوصِ دارایی در
 * قراردادِ M1 وجود ندارد — `onAssetError`ِ [`canvas-binding`](./canvas-binding.ts)
 * تنها راهِ دیدنش است.
 */
export async function registerSceneAssets(
  api: CanvasApi,
  assets: readonly HbAsset[],
  resolver: AssetResolver,
  onError?: (asset: HbAsset, cause: unknown) => void,
): Promise<void> {
  if (assets.length === 0) return;
  // ★ چیزی که موتور از قبل دارد دوباره resolve نمی‌شود. در M3 هر resolve یک
  //   URLِ امضاشده‌ی تازه است و هزینه‌ی شبکه دارد، نه فقط یک lookup.
  const known = (api as unknown as { getFiles?: () => EngineFiles }).getFiles?.() ?? {};

  for (const asset of assets) {
    if (Object.prototype.hasOwnProperty.call(known, asset.fileId)) continue;
    try {
      const dataURL = await resolver.resolve(asset.fileId);
      // رشته‌ی خالی یعنی «الان نمی‌شود نشانش داد» — placeholderِ موتور می‌مانَد،
      // که از یک تصویرِ خرابِ ثبت‌شده بهتر است.
      if (!dataURL) continue;
      api.addFiles([
        { id: asset.fileId, dataURL, mimeType: asset.mime, created: asset.createdAt },
      ] as never);
    } catch (cause) {
      onError?.(asset, cause);
    }
  }
}
