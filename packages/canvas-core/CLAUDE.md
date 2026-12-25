# CLAUDE.md — `@hamboom/canvas-core`

موتور بوم هم‌بوم. ماژول **M1** — اولین و پرریسک‌ترین ماژول پروژه.

**قبل از کار بخوان:** [TODO.md](../../TODO.md) (نقشه‌ی گام‌به‌گام) و
[ARCHITECTURE_DECISIONS.md](../../ARCHITECTURE_DECISIONS.md) — به‌ویژه
ADR-003، ADR-007، ADR-008، ADR-010، ADR-016، ADR-017، ADR-022.

## خط قرمزها

1. **بدون شبکه.** این پکیج نباید `yjs`، `y-*`، `@hamboom/sdk`، `@hamboom/storage`،
   `@hamboom/auth-core`، `axios` یا هر HTTP client دیگری را import کند. ESLint
   (`canvasCoreBoundaries`) این را خطا می‌کند. ارتباط با بیرون **فقط** از طریق
   `CanvasSyncAdapter` در [src/sync/](src/sync/).
2. **بوم RTL نیست.** مختصات بوم ریاضی است؛ `x` همیشه به راست افزایش می‌یابد.
   RTL فقط به متنِ داخل عناصر و به [src/ui/](src/ui/) مربوط است. این تفکیک را
   با هیچ «اصلاح»ی خراب نکن — نتیجه‌اش یک کلاس گیج‌کننده از باگ هندسی است.
3. **`element.type` را مستقیم نخوان.** همیشه `getKind(element)`. تنها استثنا
   `elements/mapping.ts` است (ADR-010).
4. **داده‌ی در حال شکل‌گیری وارد سند نمی‌شود.** استروک قلم، پیش‌نمایش کشیدن،
   لیزر پوینتر → `emitEphemeral`. فقط نتیجه‌ی نهایی در `pointerup` (ADR-022).
5. **مسیر کانکتور مشتق‌شده است، نه ذخیره‌شده.** `routeConnector` باید خالص و
   قطعی باشد — ورودی یکسان، خروجی بیت‌به‌بیت یکسان در هر مرورگر (ADR-008).
6. **`packages/shared-types` را بدون تایید مالک تغییر نده** (ADR-021).
7. **نوشتن به صحنه فقط از `commitGesture`/`commitSystemUpdate`**
   ([engine/scene-commit.ts](src/engine/scene-commit.ts)) یا با `captureUpdate`
   صریح. قاعده‌ی ESLint `require-capture-update` نوشتنِ خامِ بدونِ انتخاب را خطا
   می‌کند (ADR-026) — سه‌بار همین باگ ظاهر شد، آخری‌اش را همین قاعده در
   `sticky-tool` گرفت.

## ساختار

| پوشه | مسئولیت | گام TODO |
|---|---|---|
| [src/engine/](src/engine/) | wrapper موتور رندر، gate فونت | ۱٫۱ |
| [src/text/](src/text/) | bidi، shaping، اندازه‌گیری فارسی | ۱٫۲–۱٫۴ |
| [src/sync/](src/sync/) | قرارداد `CanvasSyncAdapter` + آداپتور لوکال | ۲٫۲ |
| [src/elements/](src/elements/) | سازنده و نگاشت انواع عنصر | ۲٫۳، ۳٫۲–۳٫۶ |
| [src/theme/](src/theme/) | پالت استیکی، توکن میرو-استایل | ۳٫۱ |
| [src/tools/](src/tools/) | ابزارهای تعاملی بوم | ۳٫۲–۳٫۷ |
| [src/ui/](src/ui/) | نوار ابزار، پنل‌ها، منوها (RTL) | ۴٫۲–۴٫۴ |
| [src/export/](src/export/) | PNG/SVG/PDF در مرورگر — زیرمسیرِ جدای `@hamboom/canvas-core/export`، **فقط با `import()`** | M7 فاز ۳ |
| `dev/` | اپ دموی Vite — دیپلوی نمی‌شود | ۰٫۲ |
| `dev/templates/` | تعریفِ قالب‌های فارسی با سازنده‌های خودِ پکیج؛ `build:templates` از رویش JSON (`apps/api/templates`) و تصویر (`apps/web`) می‌سازد | M7 فاز ۴ |
| `test/` | تست دود و یکپارچه | ۰٫۲، ۶٫۱ |

هر پوشه‌ی `src/` یک `README.md` با جزئیات مسئولیت و قواعدش دارد.

## دستورات

```bash
pnpm --filter @hamboom/canvas-core dev           # دموی لوکال روی 127.0.0.1:15180
pnpm --filter @hamboom/canvas-core test          # vitest یک‌بار
pnpm --filter @hamboom/canvas-core test:watch
pnpm --filter @hamboom/canvas-core test:coverage # پوشش + گیتِ ۶۰٪ (elements/text/sync)
pnpm --filter @hamboom/canvas-core test:e2e      # Playwright — مرورگرِ واقعی (نیاز: playwright install chromium)
pnpm --filter @hamboom/canvas-core probe:export  # زمان، حجم، حافظه و P2 ِ خروجی (تنها اجرا شود؛ EXPORT_SIZES=100 برای اجرای کوتاه)
pnpm templates:build                             # از ریشه: قالب‌ها را در مرورگرِ واقعی می‌چیند و می‌نویسد؛ بعدش `pnpm templates:publish`
#   ⚠️ در مرورگر، چون اندازه‌ی متنِ فارسی فقط آنجا درست است. `node scripts/build-templates.mjs --check` فقط می‌گوید فایل‌ها کهنه‌اند یا نه
pnpm --filter @hamboom/canvas-core typecheck
pnpm --filter @hamboom/canvas-core lint
```

## تله‌های شناخته‌شده‌ی موتور

این‌ها را در مرورگر یاد گرفتیم، نه در تست. jsdom هیچ‌کدام را نمی‌گیرد.

| تله | نشانه | راه درست |
|---|---|---|
| `.excalidraw` هنگام `excalidrawAPI` هنوز در DOM نیست | ابزار بی‌صدا ساخته نمی‌شود | به `document` گوش بده و در لحظه با `closest()` فیلتر کن |
| `api.onChange` برای `updateScene` **برنامه‌ای** صدا زده نمی‌شود | نمایشگر صفر می‌ماند در حالی که صحنه پر است | بعد از هر نوشتن برنامه‌ای، خودت refresh کن |
| بعد از `updateScene`، `getAppState()` هنوز قدیمی است | انتخاب ست شده ولی پنل ظاهر نمی‌شود | یک تیک با `setTimeout(fn, 0)` صبر کن |
| **`getAppState()` درست بعد از pan/zoom (چرخِ ماوس هم) یک فریمْ کهنه است** | لایه‌ای که از getAppState پروجکت می‌کند (مثلِ مکان‌نمای حضور) روی **panِ خالص** جا می‌ماند؛ `onChange` هم که fire شود کمک نمی‌کند چون همان مقدارِ کهنه را می‌خواند | مقادیرِ نما را از خودِ `onScrollChange` در state بگذار و از آن پروجکت کن، نه از getAppState (گام ۴٫۴/Q1) |
| **`requestAnimationFrame` در تب پس‌زمینه اجرا نمی‌شود** | به‌روزرسانی تا برگشت کاربر معلق می‌ماند | برای منطق (نه انیمیشن) `setTimeout` استفاده کن |
| موتور رویداد اشاره‌گر مصنوعی را نمی‌پذیرد | تست خودکار وارد حالت ویرایش نمی‌شود | ورودی واقعی لازم است |
| **موتور صفحه‌کلید را روی خودِ `canvas` گوش می‌دهد، نه `document`** | `dispatch` کردنِ `Ctrl+Z` روی `document` بی‌اثر است → ممکن است اشتباهاً نتیجه بگیری «عملیات اصلاً undo نمی‌شود» (نزدیک بود در z-order همین شود) | رویدادِ صفحه‌کلید را روی `canvas.excalidraw__canvas` (یا کانتینرش) بفرست؛ در آزمونِ مرورگری هم همان‌جا |
| **تغییر `version` بدون `versionNonce`** | تغییر ورودی undo جدا نمی‌سازد؛ یک Ctrl+Z کل عملیات قبلی را برمی‌گرداند | همیشه `bumpVersion()` که هر دو را بالا می‌برد (ADR-026) |
| گروه‌کردن چند تغییر زیر یک undo | — | همه در **یک** `updateScene({ captureUpdate: "IMMEDIATELY" })` (ADR-026) |
| **`NEVER`/`EVENTUALLY` خطِ پایه‌ی تاریخچه را جلو می‌برند** | در جریان دو-مرحله‌ای (مثلاً تصویرِ pending→saved)، اگر مرحله‌ی اول `NEVER` باشد و دوم `IMMEDIATELY`، یک undo فقط مرحله‌ی دوم را برمی‌گرداند نه کل ساخت را | **creation** را در مرحله‌ی اول `IMMEDIATELY` بگذار و به‌روزرسانی‌های بعدیِ همان ژست را `NEVER` (گام ۳٫۶) |
| ★★ **لایه‌ای که از مختصاتِ بوم پروجکت می‌کند نباید property منطقی برای مبدأ داشته باشد** | در سندِ `dir="rtl"`، `inset-inline-start: 0` می‌شود `right: 0` و عنصر به اندازه‌ی `عرضِ لایه − عرضِ عنصر` پرت می‌شود. **`transform` درست است**، پس تستِ واحد سبز می‌مانَد — jsdom **layout ندارد** و فقط رشته‌ی transform را می‌سنجد. سنجیده در M2 گام ۳٫۷: `transform.x = 220` ولی `left`ِ واقعی ۷۷۹٫۴ | روی خودِ **لایه** `direction: ltr` بگذار (استثنای بومِ ADR-016؛ `left`ِ خام را گیتِ Stylelint می‌گیرد) و اگر متنِ فارسی داخلش هست، روی همان متن `direction: rtl` برگردان. الگوی دوم برای مقدارِ **محاسبه‌شده در JS**: `left` را inline در کامپوننت بگذار — همان کاری که `ContextMenu` می‌کند |

### ★★ دو تله‌ی فونت و خروجی (M7 فاز ۳)

- **وزنِ `@font-face` در [fonts.css](src/theme/fonts.css) باید دقیقاً همان عددِ موتور باشد** (`Excalifont`/`Virgil` = ۴۰۰، `Nunito` = ۵۰۰)، نه `100 900`.
  مرورگر چهره‌های یک خانواده را فقط وقتی با `unicode-range` ترکیب می‌کند که وزن و استایلشان یکی باشد؛ وگرنه یک گروه را برمی‌دارد و گروهِ دیگر به فونتِ سیستم
  می‌افتد. از M1 تا M7 کلِ فارسیِ بوم با Times New Roman کشیده می‌شد و چون خوانا بود کسی ندید. نگهبان: `e2e/fonts.spec.ts`.
- **بومِ بیش‌ازحد بزرگ خطا نمی‌دهد، خالی می‌مانَد.** `toBlob` در آن حالت `null` می‌دهد ولی `getImageData` بی‌خطا صفر برمی‌گردانَد (PDFِ سیاه). `holdsPixels` در
  [export-board.ts](src/export/export-board.ts) پیش از هر کدگذاری همین را می‌آزماید؛ برش ندار.

## تله‌های تستِ E2E (Playwright — گام ۶٫۱)

Playwright یک Chromiumِ **واقعی** اجرا می‌کند که composite می‌کند و رویدادِ **trusted**
می‌سازد — همان چیزی که موتور می‌پذیرد. این‌ها را حین ساختِ harness یاد گرفتیم:

| تله | نشانه | راه درست |
|---|---|---|
| **`getImageData` روی canvasِ موتور بلانک است** | خواندنِ مستقیمِ پیکسل همیشه سفید برمی‌گردد (canvas روی GPU composite می‌شود) | برای پیکسل، **اسکرین‌شاتِ Playwright** بگیر (`toHaveScreenshot`/`screenshot`)، نه `getImageData` |
| **`ctx.direction` در canvas پیکسلی سنجش‌پذیر نیست** | خروجیِ `fillText` با ltr/rtl فرقی نمی‌کند؛ run‌های دوجهته بازچینش نمی‌شوند | جهتِ متن را با **شمارنده‌ی فراخوانیِ wrapper** بسنج (نگهبانِ ADR-025)، نه diff پیکسلی |
| **golden از canvas ناپایدار است** | rough.js هر شکل را با seedِ تازه می‌کشد → diff بینِ اجراها | golden فقط برای رابطِ **CSSـیِ قطعی** (مثلِ پالت)؛ برای canvas از ادعای رفتاری استفاده کن |
| **کلیکِ ماوس روی canvas، کیبورد را به موتور نمی‌رساند** | `Ctrl+Z` بعد از کلیک بی‌اثر است (undo کار نمی‌کند) با اینکه activeElement کانتینر است | کانتینرِ `.excalidraw-container` را **صریح focus** کن، بعد `page.keyboard.press("Control+KeyZ")` |
| **canvasِ وصل‌نشده `ctx.direction` را نادیده می‌گیرد** | canvasِ `createElement`نشده در DOM، در هدلس direction را اعمال نمی‌کند | برای probeِ رندر، canvas را به DOM append کن |
| **StrictMode + APIِ امریِ Excalidraw ناسازگارند** ([ADR-028](../../ARCHITECTURE_DECISIONS.md#adr-028)) | StrictMode موتور را دوبار mount/unmount می‌کند؛ بعدش `onChange → setSnapshot` مرده می‌مانَد و پنل با **هیچ** انتخابِ موتوری به‌روز نمی‌شود (منطقِ refreshCounts درست است). لغوِ listener درمانش نکرد | دمو در `<StrictMode>` نیست (`dev/main.tsx`). **ریسکِ M3:** apps/web قبل از StrictMode باید الگوی امن را probe کند — ADR-028 |
| **کیبوردِ `Escape` انتخاب را در این نسخه پاک نمی‌کند** | `press("Escape")` بعد از انتخاب، selection را صفر نمی‌کند | برای لغوِ انتخاب، روی فضای خالیِ بوم کلیک کن |
| **سلکتورِ aria-labelِ فارسی با نیم‌فاصله (ZWNJ) match نمی‌شود** | `[aria-label='هم‌ترازی افقی']` چیزی پیدا نمی‌کند چون U+200C در رشته هست | با `page.evaluate` روی زیررشته‌ی بدونِ ZWNJ («ترازی»/«توزیع») تطبیق بده |
| **کلیپ‌بوردِ سیستم بینِ تست‌ها مشترک است و نوشتنش async است** | `Ctrl+X` بعد `Ctrl+V` گاهی **۲ عنصر** برمی‌گرداند نه ۳: موتور روی همان Ctrl+X کلیپ‌بورد را async با فرمتِ خودش بازنویسی می‌کند، و در آن پنجره paste هنوز **نشانه‌ی تستِ قبلی** را می‌بیند → مسیرِ «متنِ خارجی» → یک استیکی. **باگِ محصول نیست** (هیچ انسانی این‌قدر سریع تایپ نمی‌کند)؛ ولی flakeِ ~۱ در ۵ روی **اجرای سرد** می‌سازد | قبل از `Ctrl+V` صریح صبر کن تا کلیپ‌بورد محتوای داخلی داشته باشد (`waitForInternalClipboard` در [`e2e/clipboard.spec.ts`](e2e/clipboard.spec.ts)) |
| **مهلتِ ثابت (`waitForTimeout`) روی اجرای سرد کم می‌آید** | تست به‌جای رفتار، سرعتِ ماشین را می‌سنجد؛ اولین اجرا بعد از پاک‌شدنِ کشِ Vite می‌افتد | همیشه `expect.poll` روی یک **شرط**، نه مهلتِ ثابت. برای بازتولیدِ حالتِ سرد: `rm -rf node_modules/.vite` |

## نکات فنی

- ★ **`HamboomCanvas` propِ `onPointerUpdate` دارد** (M3 گام ۸٫۵، تاییدِ مالک ۱۴۰۵/۰۶/۱۰): `onPointerUpdate`ِ
  موتور را که **مختصاتِ صحنه** می‌دهد به بیرون forward می‌کند، پس مصرف‌کننده (اپ) بی هیچ تبدیلِ پیکسل→صحنه
  مکان‌نمای محلی را برای حضور emit می‌کند. این گپِ ثبت‌شده‌ی M2 §۴ را می‌بندد (صفر تکرارِ فرمول، ADR-024).
- ★ **`Toolbar` propِ `orientation` دارد** (M3 گام ۹٫۱، تاییدِ مالک ۱۴۰۵/۰۶/۱۲): `"horizontal"` (پیش‌فرض،
  پایین-وسط، سازگار با گذشته) یا `"vertical"` (لبه‌ی `--center-start`، ستونی). افزایشی و backward-compatible —
  مصرف‌کننده‌های موجود بی‌تغییر می‌مانند. جای‌گذاری از همان `overlay-layout.css` (اسلاتِ نو `--center-start`)، با
  logical properties (RTL بی‌آینه، Stylelint-clean). `apps/web` (نوار ابزارِ بورد) با `orientation="vertical"` مصرفش می‌کند.
- ★ **`HamboomCanvas` propِ `hideNativeUI` دارد** (M3 گام ۹٫۱ پولیش، تاییدِ مالک ۱۴۰۵/۰۶/۱۲): وقتی مصرف‌کننده
  رابطِ خودش را می‌گذارد (نوار ابزارِ عمودی)، chromeِ نیتیوِ excalidraw (نوار/منو/فوتر) تکراری است. با این prop یک
  wrapperِ `display:contents` (بی‌تأثیر بر چیدمان) کلاسِ chromeless می‌گیرد و [`canvas-chrome.css`](src/engine/canvas-chrome.css)
  دو **ظرفِ ساختاریِ** بالادست را `display:none` می‌کند. **opt-in، پیش‌فرض `false`** (دمو/تست دست‌نخورده). ⚠️ **CSS نه
  zenMode** (زن‌مود فوتر + «خروج» را نگه می‌دارد) و سلکتورْ داخلیِ excalidraw **۰٫۱۸٫۱** است (پین، ADR-003=npm) — **با
  ارتقا بازبینی شود**. چون فوترِ زومِ نیتیو هم می‌رود، مصرف‌کننده باید `ZoomControl` را وصل کند (undo با `Ctrl+Z`).
- ★ **`laser` به `HB_TOOLS` اضافه شد** (M3 گام ۹٫۱ کاملیت، تاییدِ مالک ۱۴۰۵/۰۶/۱۲): `ToolId`/`HB_TOOLS` (میانبرِ `l`) +
  آیکون در [`toolbar-icons.tsx`](src/ui/toolbar-icons.tsx) + کلیدِ `tool.laser` در i18n — نوار **۱۲ ابزار** شد
  (تست‌های شمارش به‌روز). خودِ **رفتارِ** لیزر سمتِ مصرف‌کننده است (`emitEphemeral({kind:"laser"})` + رندرِ روکش)؛ اینجا
  فقط مدلِ ابزار. `EphemeralPayload` لیزر از M2 در قرارداد بود.
- ★ **`image-tool` — `addFiles` بعد از flip به saved** (M3 گام ۱۱٫۲، تاییدِ مالک ۱۴۰۵/۰۶/۱۴): ترتیبِ پیشین
  (pending → addFiles → saved) باعث می‌شد **آپلودکننده تصویرِ خودش را رندرشده نبیند** (قابِ خالی تا reload) — چون
  موتور باینریِ ثبت‌شده روی عنصرِ pending را بعدِ flip به saved رندر نمی‌کند. حالا (pending → saved → **addFiles**)
  همان ترتیبِ مسیرِ بارگذاریِ سند/همتاست و فوری رندر می‌شود. undo دست‌نخورد (addFiles تغییرِ صحنه/ژست نیست). نگهبان:
  ادعای `callSeq` در [`image-tool.test.ts`](src/tools/image-tool.test.ts) (با move-break قرمز شد). اثباتِ رندر مرورگر است.
- **پکیج JIT است:** `exports` مستقیماً به `src/*.ts` اشاره می‌کند و build ندارد.
  مصرف‌کننده‌ها (همه Vite هستند) خودشان transpile می‌کنند. الگوی internal package
  در Turborepo. اگر روزی یک مصرف‌کننده‌ی Node خالص اضافه شد، آن‌وقت build لازم می‌شود.
- **دو فایل پیکربندی Vite:** `vite.config.ts` (root روی `dev/`) برای دمو و
  `vitest.config.ts` (root روی ریشه‌ی پکیج) برای تست. ادغام نکن.
- **`ENGINE_STAGE` در [src/index.ts](src/index.ts)** پله‌ی فعلی ADR-003 را نگه می‌دارد.
  عبور از `"patch"` به `"fork"` نیاز به تایید مالک دارد.

## چیزهایی که اینجا انجام نمی‌شوند

اتصال به سرور، Yjs، احراز هویت، ذخیره‌سازی، کامنت (فقط دکمه‌ی ابزارش و رویدادِ `comments-changed` این‌جاست، بقیه در `apps/web`)، گالری قالب (فقط **تعریفِ** قالب‌ها در `dev/templates/` است)،
export سمت سرور (خروجی فقط در مرورگر است، [ADR-072](../../ARCHITECTURE_DECISIONS.md#adr-072))، داشبورد. فهرست کامل در انتهای [TODO.md](../../TODO.md).
