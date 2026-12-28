import { Excalidraw, mutateElement } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
} from "react";

import { getKind, isPolygon } from "../elements/mapping";
import { defaultTextAlignFor, type TextDirection } from "../text/bidi";
import { HB_FRAME_DEFAULTS } from "../theme/defaults";
import { HB_FONT_NAME, HB_LOOK } from "../theme/tokens";
import { assertAssetPathConfigured } from "./asset-path";
import { installCanvasTextDirection } from "./canvas-direction";
import { guardDocumentDirection } from "./document-direction-guard";
import { guardEditorDirection } from "./editor-direction";

import "@excalidraw/excalidraw/index.css";
// فونت‌ها بخشی از پکیج‌اند تا مصرف‌کننده نتواند فراموششان کند.
import "../theme/fonts.css";
import "./canvas-chrome.css";

export interface HamboomCanvasProps {
  /**
   * وقتی موتور آماده شد با دسته‌ی امری آن صدا زده می‌شود.
   * از اینجا می‌شود صحنه را خواند/نوشت، ابزار فعال را عوض کرد و رویدادها را شنید.
   */
  onReady?: (api: ExcalidrawImperativeAPI) => void;
  /** فقط-خواندنی — در گام ۴٫۴ به `CanvasPermissions.canEdit` وصل می‌شود. */
  viewModeEnabled?: boolean;
  /** کد زبان رابط موتور. فارسی در گام ۴٫۲ با رابط خودمان جایگزین می‌شود. */
  langCode?: string;
  /**
   * جهت پیش‌فرض بورد — فقط برای عناصری که هیچ حرف قوی‌ای ندارند.
   * متن‌های واقعی جهتشان از محتوای خودشان می‌آید (ADR-024).
   */
  defaultDirection?: TextDirection;
  /**
   * موقعیتِ مکان‌نمای محلی در مختصاتِ **صحنه** — برای کانالِ حضور.
   *
   * ★ موتور `onPointerUpdate` را از قبل در مختصاتِ **صحنه** می‌دهد، پس مصرف‌کننده
   *   بی هیچ تبدیلِ پیکسل→صحنه آن را emit می‌کند. این propِ نازک همان گپِ ثبت‌شده‌ی
   *   M2 (§۴) را می‌بندد: دیگر لازم نیست اپ فرمولِ معکوس را از نو بنویسد (ADR-024).
   */
  onPointerUpdate?: (pointer: { x: number; y: number }) => void;
  /**
   * chromeِ نیتیوِ موتور (نوار ابزار/منو/فوتر) را پنهان کن — برای وقتی مصرف‌کننده
   * رابطِ خودش را می‌گذارد (نوار ابزارِ عمودیِ M3 گام ۹٫۱). **opt-in، پیش‌فرض `false`**
   * تا دمو و تست‌های M1 دست‌نخورده بمانند. جزئیات در [`canvas-chrome.css`](./canvas-chrome.css).
   * میانبرِ «پاک‌کردنِ کلِ بورد»ِ موتور را هم می‌بندد (`stopEngineShortcut`).
   */
  hideNativeUI?: boolean;
  /**
   * موتور پس‌زمینه نمی‌کشد، تا صفحه‌ی مصرف‌کننده زیرش پس‌زمینه‌ی خودش را داشته باشد (شبکه‌ی بورد). پیش‌فرض: سفید. خروجیِ تصویر
   * در هر دو حالت زمینه‌ی سفیدِ خودش را دارد.
   */
  transparent?: boolean;
}

/**
 * میانبرهایی که با رابطِ خودمان نباید به موتور برسند. `preventDefault` عمداً **نیست**: داخلِ ویرایشگرِ متن `Ctrl+Backspace` یک کلمه
 * را پاک می‌کند و آن کارِ مرورگر است.
 *
 * - `Ctrl+Delete` و `Ctrl+Backspace`: موتور پنجره‌ی انگلیسیِ «Clear canvas» را باز می‌کند، با دکمه‌ی تاییدِ از پیش انتخاب‌شده؛ یعنی
 *   یک `Enter` کلِ بورد را پاک می‌کرد. ⚠️ `UIOptions.canvasActions.clearCanvas` فقط دکمه‌ی منو را برمی‌دارد، نه این کلید را.
 * - `Ctrl+'`: شبکه‌ی موتور را روشن می‌کند، که هر چیزی را هنگامِ کشیدن روی خانه‌هایش می‌پراند، و هم‌ترازی را هم خاموش می‌کند؛ رابطِ
 *   ما هم کلیدی برای خاموش‌کردنش ندارد. ⚠️ propِ `gridModeEnabled` جلوی این میانبر را نمی‌گیرد.
 */
function stopEngineShortcut(event: KeyboardEvent): void {
  if (!event.ctrlKey && !event.metaKey) return;
  if (event.key === "Delete" || event.key === "Backspace" || event.code === "Quote") {
    event.stopPropagation();
  }
}

/**
 * `Escape` داخلِ کادرِ نامِ فریم. موتور کادر را می‌بندد، ولی همان کلید به کارِ کلیِ Escapeش هم می‌رسد و آن کلِ وضعیتِ کهنه را
 * برمی‌گردانَد، با «نامِ این فریم دارد عوض می‌شود»؛ از آن‌جا تا رفرش هیچ‌چیز با کشیدن جابه‌جا نمی‌شد.
 *
 * پس کلید به موتور نمی‌رسد و فوکوس به بوم برمی‌گردد: خودِ موتور با رفتنِ فوکوس نام را ثبت و کادر را می‌بندد.
 */
function endFrameRename(event: KeyboardEvent): void {
  const target = event.target as HTMLElement;
  if (event.key !== "Escape" || !target.closest("[id*='-frame-name-']")) return;
  event.stopPropagation();
  target.closest<HTMLElement>(".excalidraw-container")?.focus();
}

type EngineChange = NonNullable<ComponentProps<typeof Excalidraw>["onChange"]>;

/**
 * فریمِ تازه بی‌نام است و موتور بالایش «Frame» می‌نویسد؛ نامِ فارسی در خودِ عنصر می‌نشیند تا همکار و خروجی هم همان را ببینند.
 *
 * ⚠️ در همان عنصر نوشته می‌شود، نه در یک نسخه‌ی تازه: موتور وسطِ کشیدنِ فریم به همان شیء اشاره دارد و با عوض‌شدنش کشیدن قطع
 * می‌شد. نامِ خالی هم دست نمی‌خورد، چون یعنی کاربر همین حالا دارد نام را می‌نویسد.
 */
function nameFrames(elements: Parameters<EngineChange>[0]): void {
  for (const element of elements) {
    if (getKind(element) !== "frame") continue;
    const frame = element as Extract<typeof element, { type: "frame" }>;
    if (frame.name === null) mutateElement(frame, { name: HB_FRAME_DEFAULTS.name });
  }
}

/**
 * پوسته‌ی هم‌بوم روی موتور رندر Excalidraw.
 *
 * در گام ۱٫۱ این کامپوننت عمداً نازک است: فقط موتور را با تضمین‌های
 * زیرساختی هم‌بوم بالا می‌آورد. لایه‌های محصولی (عناصر، ابزارها، رابط RTL)
 * در فازهای ۲ تا ۴ روی همین نقطه می‌نشینند.
 *
 * **قواعدی که همین‌جا اعمال می‌شوند:**
 * - اصل P2 — اگر مسیر دارایی‌ها ست نشده باشد، به‌جای دانلود بی‌صدا از CDN
 *   خارجی، صریح خطا می‌دهد.
 * - [ADR-017](../../../../ARCHITECTURE_DECISIONS.md#adr-017) — بوم تا آماده
 *   شدن فونت‌ها رندر نمی‌شود، وگرنه عرض متن با فونت fallback اندازه‌گیری
 *   می‌شود و بعداً می‌پرد.
 *
 * @see ../../../../TODO.md گام ۱٫۱
 */
export function HamboomCanvas({
  onReady,
  viewModeEnabled = false,
  langCode = "fa-IR",
  defaultDirection = "rtl",
  onPointerUpdate,
  hideNativeUI = false,
  transparent = false,
}: HamboomCanvasProps) {
  // اگر مسیر دارایی‌ها ست نشده باشد باید همین اول بشکند، نه اینکه بی‌صدا
  // از اینترنت فونت بگیرد. throw داخل بدنه‌ی رندر تا error boundary بگیردش.
  assertAssetPathConfigured();

  const [fontsReady, setFontsReady] = useState(false);
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  // ⚠️ هر دو باید بینِ رندرها همان تابع بمانند: موتور با propِ تازه دوباره رندر می‌شود و `onChange` می‌دهد، و صفحه‌ای که با همان
  // `onChange` رندر شود در حلقه‌ی بی‌پایان می‌افتد.
  const keepApi = useCallback(
    (api: ExcalidrawImperativeAPI) => {
      apiRef.current = api;
      onReady?.(api);
    },
    [onReady],
  );
  /**
   * موتور برای هر خطِ انتخاب‌شده دستگیره‌ی نقطه‌به‌نقطه می‌گذارد. چندضلعی هم برایش خط است، ولی برای کاربر یک شکل: با کشیدنِ یکی از
   * آن‌ها گوشه‌اش باز می‌شد. از propِ خودِ موتور می‌آید نه از `api.onChange`، تا زیرِ StrictMode اشتراکِ مرده نماند (ADR-032) و
   * پیش از شنونده‌ی همگام‌سازی اجرا شود.
   */
  const correctScene = useCallback<EngineChange>((elements, state) => {
    nameFrames(elements);
    const editor = state.editingLinearElement ?? state.selectedLinearElement;
    const line = editor && elements.find(({ id }) => id === editor.elementId);
    if (!line || !isPolygon(line)) return;
    apiRef.current?.updateScene({
      appState: { editingLinearElement: null, selectedLinearElement: null },
      captureUpdate: "NEVER",
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    // ADR-017 — اندازه‌گیری متن روی canvas باید بعد از لود فونت انجام شود.
    // `fonts.ready` به‌تنهایی کافی نیست: فقط منتظرِ فونتی می‌مانَد که کسی خواسته باشد، و تا پیش از اولین
    // متنِ بوم هیچ‌کس Vazirmatnِ بوم را نخواسته. پس همین‌جا صریح خواسته می‌شود. شکستِ شبکه بوم را نمی‌بندد.
    void document.fonts
      .load(`20px ${HB_FONT_NAME}`, "ب")
      .catch(() => [])
      .then(() => document.fonts.ready)
      .then(() => {
        if (!cancelled) setFontsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Excalidraw جهت و زبان کل سند را عوض می‌کند؛ اثرش خنثی می‌شود.
  useEffect(() => guardDocumentDirection(), []);

  // ADR-024 — سومین مصرف‌کننده‌ی جهت: ویرایشگر inline. موتور روی آن `dir="auto"`
  // می‌گذارد که «اولین حرف قوی» را ملاک می‌گیرد؛ اگر با بوم هم‌راستا نشود، متن
  // هنگام ورود و خروج از ویرایش می‌پرد.
  useEffect(() => guardEditorDirection(), []);

  // ADR-023/ADR-025 — موتور `ctx.direction` را ست نمی‌کند، پس متن فارسی با جهت
  // پایه‌ی LTR چیده می‌شود. باید **قبل از اولین رندر** نصب شود، نه در یک effect —
  // موتور عناصر را کش می‌کند و متنی که یک‌بار اشتباه کشیده شد دوباره کشیده نمی‌شود.
  installCanvasTextDirection();

  if (!fontsReady) {
    return (
      <div className="hb-canvas-loading" role="status" aria-live="polite">
        در حال آماده‌سازی بوم…
      </div>
    );
  }

  // ★ payloadِ موتور در مختصاتِ صحنه است؛ فقط `{x,y}` را به مصرف‌کننده می‌دهیم.
  const handlePointer: ComponentProps<typeof Excalidraw>["onPointerUpdate"] = onPointerUpdate
    ? (payload) => onPointerUpdate({ x: payload.pointer.x, y: payload.pointer.y })
    : undefined;

  // wrapperِ نازک فقط قلابِ CSSِ `hideNativeUI` و گرفتنِ چند کلید پیش از موتور است — `display: contents` دارد
  // (canvas-chrome.css) پس هیچ باکسی نمی‌سازد و چیدمانِ بوم عوض نمی‌شود.
  return (
    <div
      className={`hb-canvas${hideNativeUI ? " hb-canvas--chromeless" : ""}`}
      onKeyDownCapture={(event) => {
        endFrameRename(event);
        if (hideNativeUI) stopEngineShortcut(event);
      }}
    >
      <Excalidraw
        excalidrawAPI={keepApi}
        onChange={correctScene}
        viewModeEnabled={viewModeEnabled}
        langCode={langCode}
        detectScroll={false}
        onPointerUpdate={handlePointer}
        initialData={{
          appState: {
            // spike گام ۱٫۳ب: `text-align` ویرایشگر inline از همین مقدار می‌آید و
            // پیش‌فرض موتور `"left"` است — یعنی متن فارسی چپ‌چین. مقدار منطقی از
            // `defaultTextAlignFor` می‌آید تا با بقیه‌ی لایه‌ها یک منبع داشته باشد.
            currentItemTextAlign: defaultTextAlignFor(defaultDirection),
            // پیش‌فرضِ موتور خطِ لرزانِ دست‌نویس است؛ شکلی که کاربر می‌کشد هم مثلِ قالب‌ها و استیکی صاف باشد.
            currentItemRoughness: HB_LOOK.roughness,
            // گام ۵٫۱ — snap به عناصر + خطوطِ راهنمای هم‌ترازی هنگام درگ، به‌صورت
            // پیش‌فرض روشن (سبکِ میرو). snap به شبکه با `gridModeEnabled` جداست و
            // در دمو با یک toggle آزمودنی است.
            objectsSnapModeEnabled: true,
            ...(transparent ? { viewBackgroundColor: "transparent" } : {}),
          },
        }}
      />
    </div>
  );
}
