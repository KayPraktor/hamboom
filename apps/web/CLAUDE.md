# CLAUDE.md — `@hamboom/web`

اپِ وبِ کاربر — احراز هویت، داشبورد، پوسته‌ی بورد، نوار ابزار. **ماژول M3، فاز ۸–۹.**
React 19 + Vite 6 + TypeScript + TanStack Router (code-based) + TanStack Query.

**قبل از کار بخوان:** [TODO فاز ۸](../../TODO-M3-backend-api.md) · [PLAN §۵](../../PLAN.md) ·
ADRها: **[ADR-016](../../ARCHITECTURE_DECISIONS.md#adr-016)** (RTL) ·
**[ADR-017](../../ARCHITECTURE_DECISIONS.md#adr-017)** (فونت) ·
**[ADR-032](../../ARCHITECTURE_DECISIONS.md#adr-032)** (StrictMode) ·
**[ADR-035](../../ARCHITECTURE_DECISIONS.md#adr-035)** (undo) · ADR-038 (رد ≠ بستن).

## خط قرمزها

1. **P2 — هیچ سرویسِ خارجی در runtime.** بدون Google Fonts، CDN، Sentry SaaS.
   فونتِ Vazirmatn **خودمیزبان** از `@fontsource-variable/vazirmatn` (OFL-1.1). هر
   دارایی باید از خودِ اپ سرو شود. (آزموده: همه‌ی requestها روی `127.0.0.1`.)
2. **P6 — RTL واقعی.** `<html dir="rtl" lang="fa">` + **فقط** logical properties
   (`margin-inline-start`، نه `margin-left`). گیتِ Stylelintِ داخلِ verify اعمالش
   می‌کند (آزموده با شکستنِ عمدی). ⚠️ **استثنا: مختصاتِ بوم هرگز آینه نمی‌شود** (فاز ۸٫۴).
3. ★ **StrictMode-safe از خط اول** ([ADR-032](../../ARCHITECTURE_DECISIONS.md#adr-032)).
   بایندرِ بوم (۸٫۴) باید اشتراک را در `useEffect([api])` با cleanup بگذارد، **نه**
   در `onReady` — وگرنه زیرِ StrictMode بی‌صدا مرده می‌مانَد. اپ عمداً زیرِ StrictMode است.
4. ★ **access-token در حافظه، نه `localStorage`** (فاز ۸٫۲). فقط کوکیِ refreshِ
   HttpOnly پایدار است؛ `sdk` خودش ۴۰۱→refresh→retry را دارد. ⚠️ قطعیِ شبکه خروج **نیست**: پایین («قطعیِ اتصال»).
5. **تنها کلاینتِ API `@hamboom/sdk` است.** هیچ `fetch`ِ خام به api زده نمی‌شود —
   قرارداد و ۴۰۱-refresh و §۵ error همه آنجاست.
6. ★ **fail-closed** (۸٫۴): نقشِ ناشناخته → `viewer`؛ `token()` برای **هر تلاش**
   تازه؛ `undefined`/`null` قاطی نشوند ([درسِ M2](../realtime/CLAUDE.md)).

## ★ تصمیم: روترِ code-based (نه file-based)

گیتِ `typecheck`ِ verify با `tsc`ِ خالص اجرا می‌شود، بدونِ Vite. پلاگینِ
file-based یک `routeTree.gen.ts` می‌سازد که هنگامِ `tsc` باید از قبل باشد —
یعنی یا فایلِ تولیدی commit شود یا هوکِ codegen پیش از typecheck. code-based هر
دو را حذف می‌کند و کاملاً typed می‌مانَد. مسیرها در [`src/router.tsx`](src/router.tsx).

## ساختار

| مسیر | چیست | فاز |
|---|---|---|
| `index.html` · `src/main.tsx` | ریشه: RTL، StrictMode، QueryClient، ErrorBoundary | ۸٫۱ ✅ |
| `src/router.tsx` · `src/routes/` | روترِ code-based + صفحات | ۸٫۱ ✅ |
| `src/fonts.ts` | گیتِ `document.fonts.ready` (برای بوم، ۸٫۴) | ۸٫۱ ✅ |
| `src/styles/app.css` | تمِ روشن/تیره + پوسته + فرم‌ها، فقط logical properties | ۸٫۱ ✅ |
| `src/api/client.ts` | singletonِ `sdk` (access در حافظه، `baseUrl=""`) | ۸٫۲ ✅ |
| `src/auth/` | `LoginPage` (موبایل/OTP) · `SessionProvider`+`session-context` · `RequireAuth` · `OfflineNotice` · `SignOutButton` · `validate` | ۸٫۲ ✅ · M7 فاز ۷ · قطعی ۱۴۰۵/۱۰/۰۷ |
| `src/dashboard/` | فهرست/ساخت/نشان/جستجو + **ریلِ فولدرِ per-team** (`FolderNav`) + **سطلِ بازیافت** + منوی کارت (`BoardCardMenu`، با تکثیر) + گالریِ «بوردِ جدید» (`NewBoardDialog`) + ردیفِ «شروعِ بوردِ تازه» (`QuickStart`) + تصویرِ کارت (`BoardThumb`) | ۸٫۳ ✅ · M7 فاز ۴ · صفحه‌ی اول ۱۴۰۵/۱۰/۰۷ |
| `src/team/` | اعضا/دعوت/نقش + پذیرشِ دعوت (`/invite#<توکن>`) | ۸٫۳ ✅ · M7 فاز ۷ |
| `src/board/` | پوسته‌ی بورد: `HamboomCanvas` + `YjsSyncAdapter` + گرفتنِ ویرایشِ محلی + **مکان‌نمای زنده‌ی همتا** + **نوار ابزارِ عمودی** (`tool-flyout`، `undo-state`، `engine-tool`، `board-keys`) + **نوارِ چیزِ انتخاب‌شده و راست‌کلیک** (`SelectionLayer`) | ۸٫۴/۸٫۵/۹٫۱ ✅ · نوارِ نو ۱۴۰۵/۱۰/۰۵ · انتخاب ۱۴۰۵/۱۰/۰۵ |

## ★ حضور و دو یافته‌ی ۸٫۵ (لمسِ M1/M2 با تاییدِ مالک)

- **مکان‌نمای زنده (یافته‌ی ۳):** `BoardPage` مکان‌نمای محلی را از propِ نو `onPointerUpdate`ِ `HamboomCanvas`
  می‌گیرد (موتور **مختصاتِ صحنه** می‌دهد، بی‌تبدیل)، `emitPointer` می‌کند، `applyPeers`→state، و `PeerCursors`ِ M1
  را با `sceneToOverlayPixel` رندر می‌کند. نما از `onScrollChange` (نه getAppState — درسِ Q1). **تکرارِ فرمولِ
  پیکسل→صحنه صفر است** (ADR-024). لمسِ **M1**: propِ افزایشیِ `onPointerUpdate`.
- **مهرِ تنبلِ `schemaVersion` (یافته‌ی ۲):** `BoardPage` یک `new Y.Doc()`ِ ساده می‌دهد، نه `createBoardDoc()` —
  وگرنه هر باز شدنِ تب یک opِ اضافی (کلاینتِ فانتوم در state vector) می‌ساخت. adapter (**M2**) نسخه را روی اولین
  نوشتنِ واقعی و فقط اگر بی‌نسخه باشد مهر می‌زند.

## ★★ گرفتنِ ویرایشِ محلی — تکه‌ای که M1/M2 به M3 سپرد (فاز ۸٫۴)

`createCanvasBinding` فقط **remote→بوم** است. طرفِ **محلی** (ویرایشِ کاربر → سرور) کارِ اپ است و
دموها فقط ژست‌های خاص (استیکی/تصویر) را دستی emit می‌کردند. [`BoardPage`](src/board/BoardPage.tsx) این
پل را می‌سازد:

- **`onChange` = فقط تغییرِ محلی.** تله‌ی M1: `updateScene`ِ **برنامه‌ای** (اعمالِ remote) `onChange` را
  fire **نمی‌کند** — پس onChange یعنی ویرایشِ کاربر و اکو ممکن نیست.
- **ضدِ اکو:** `known` (id→version) روی هر اعمالِ remote هم به‌روز می‌شود (binding پیچیده می‌شود) تا دیف
  عنصرِ همتا را دوباره emit نکند.
- **★★ emitِ زنده (نه settle):** debounce **ندارد** — هر onChange روی یک `queueMicrotask` دیف و emit می‌شود؛
  throttleِ واقعی کارِ `createEmitScheduler`ِ canvas-sync است (۵۰ms درگ / فوریِ ساخت‌وحذف / ۱۵۰ms متن). اگر اپ
  اینجا هم debounce کند، scheduler حالت‌های میان‌درگ را **هرگز نمی‌بیند**. ⚠️ **`queueMicrotask` نه `requestAnimationFrame`:**
  rAF در تبِ پس‌زمینه می‌ایستد (سنجیده شد: درگ آنجا فقط ۱ update).
- **گروه‌بندیِ ژست:** `gestureId` از [`gesture-tracker.ts`](src/board/gesture-tracker.ts) می‌آید — در طولِ یک درگ
  **ثابت**، بینِ ژست‌ها نو (مرز از فاصله‌ی زمانی). scheduler با همان id گروه می‌کند → یک درگ = یک ورودیِ undo = یک
  `Ctrl+Z` (وگرنه تله‌ی «بی‌ژست» یا «هر تیک یک ورودی» M2). تست‌دار و خودآزمون.
- `fromExcalidraw` عنصرِ موتور را به `HbElement` می‌بَرد؛ نوعِ نگاشت‌نشده رد می‌شود.
- **پیام‌های پروتکل ([ADR-047](../../ARCHITECTURE_DECISIONS.md#adr-047)):** `onProtocolError` یک نوتیسِ فارسی نشان
  می‌دهد (نه console-only) — `error.message` از قبل فارسیِ آماده است. رشته‌ها در `canvas-sync` می‌مانند، به i18n نمی‌روند.

## ★ نوار ابزارِ عمودی (فاز ۹٫۱)

نوار ابزارِ عمودیِ شبیه‌میرو روی بومِ وصل‌شده. **همه از canvas-core reuse شد** (ADR-024) — تنها لمسِ نو، propِ
افزایشیِ `orientation="vertical"` روی `Toolbar`ِ **M1** است (تاییدِ مالک ۱۴۰۵/۰۶/۱۲، در PROGRESS مثلِ B-1 ثبت).

- **نوار همان `Toolbar`ِ canvas-core است** با `orientation="vertical"` (نه کامپوننتِ نو). `selectTool` نگاشتِ
  `ToolId`→رفتار است: موتور با `setActiveTool` (شکل=rectangle، کانکتور=arrow، فریم/متن/پاک‌کن)، استیکی/قلمِ سفارشی
  با `activate`، تصویر با انتخابگرِ فایل. میان‌برها از `toolForShortcut` (یک منبع). پالتِ ۱۲رنگه از `HB_STICKY_PALETTE`.
- **★★ نوارِ نو (۱۴۰۵/۱۰/۰۵، تاییدِ مالک): هشت دکمه، و زیرش واگرد و ازنو.** گروه‌بندی، منوی «بیشتر» (دست، تصویر، لیزر) و جای بازشدنِ همه‌چیز در `canvas-core` است
  ([`packages/canvas-core/CLAUDE.md`](../../packages/canvas-core/CLAUDE.md))؛ این‌جا فقط دو چیز به آن می‌دهیم:
  - [`tool-flyout.tsx`](src/board/tool-flyout.tsx): آنچه کنارِ ابزارِ روشن می‌آید — دوازده رنگِ استیکی، **شکل و خط با هم**، قلم (رنگ و ضخامت) و پاک‌کن. دکمه‌های رنگ و ضخامت با نوارِ انتخاب مشترک‌اند ([`picker-parts.tsx`](src/board/picker-parts.tsx)).
  - [`undo-state.ts`](src/board/undo-state.ts): خاموش و روشنیِ واگرد و ازنو. ⚠️ روی `afterTransactionCleanup` گوش می‌دهد؛ با `afterTransaction` یک قدم عقب است، چون خودِ `Y.UndoManager` روی همان رویداد گوش می‌دهد.
  - ⚠️ در صفحه‌ی کوتاه (ارتفاع تا ۵۹۰) نوار زیرِ عنوانِ بورد شروع می‌شود (`app.css`)، وگرنه روی گوشیِ افقی عنوان دکمه‌ی «انتخاب» را می‌پوشاند.
  - در تستِ مرورگر، دست و تصویر و لیزر با `pickMoreTool` ([`panel-ui.ts`](e2e/panel-ui.ts)) انتخاب می‌شوند، نه با کلیکِ مستقیم.
- **★ کلیدها پیش از موتور گرفته می‌شوند ([`board-keys.ts`](src/board/board-keys.ts)، capture روی `window`):** موتور برای بیشترِ همین حرف‌ها ابزارِ خودش را دارد. حرفِ فارسی از `event.code` خوانده می‌شود.
- **★ دکمه‌ی روشن دنبالِ موتور می‌رود ([`engine-tool.ts`](src/board/engine-tool.ts)):** موتور بعد از هر بار کشیدن خودش به «انتخاب» برمی‌گردد و میان‌برهای خودش را هم دارد.
  ابزارِ تازه‌ای که خودمان می‌سازیم باید در `OURS` بیاید، وگرنه همان لحظه‌ی انتخاب خاموش می‌شود؛ و باید `dropSelection` بزند، وگرنه شکلِ قبلی با دستگیره‌هایش زیرِ دستش می‌مانَد.
- **★★ نوشتنِ برنامه‌ایِ ابزار onChange نمی‌دهد (تله‌ی M1) → `flushLocal`ِ دستی.** استیکی/تصویر/قلم برنامه‌ای به
  صحنه می‌نویسند، پس `onChange` (که emitِ 8.4 را می‌زند) fire نمی‌شود؛ هر ابزار در callbackِ پایانش
  (`onCreated`/`onInserted`/`onCommitted`) `flushLocal` می‌کند — همان مسیرِ تک‌emit که `known` را هم درست نگه می‌دارد.
  ابزارهای موتور (شکل/متن/کانکتور/فریم/پاک‌کن) با درگِ **واقعیِ کاربر** onChange می‌دهند و خودکار emit می‌شوند.
- **★ قلم: ضدِ دو-emit.** `DrawTool` هم صحنه را می‌نویسد هم `emitElementChanges` دارد؛ چون flushLocal تنها مسیرِ
  emit است، `emitElementChanges`ِ ابزار **no-op** است و `emitEphemeral`→outboundِ واقعی (پیش‌نمایشِ زنده‌ی همتا).
  روکشِ استروکِ محلی از `sceneToOverlayPixel`ِ مشترک رندر می‌شود (صفر importِ excalidraw در web).
- **★ ابزارِ فعالِ همتا:** `emitActiveTool(id)` روی هر انتخاب؛ برچسبِ همتا از همان `HB_TOOLS` (i18n). **قرارداد از
  M2 بود** (`emitActiveTool`/`PeerState.activeTool`؛ awareness relayش می‌کند) — **صفر لمسِ M2/shared-types**.
- **استیکی بعد از یک قراردهی خودش deactivate می‌شود (M1)** → `onCreated` UI را به «انتخاب» برمی‌گرداند (پالت بسته می‌شود).
- **⚠️ تصویر به فاز ۱۱٫۲ موکول:** adapter بدونِ `assets` است → `requestAssetUpload` خطا می‌دهد؛ نوتیسِ گراسفول
  (وایرینگ آماده، فقط `assets:` به adapter در ۱۱٫۲). `createLocalAssetTransport` عمداً **نه** (بلابِ per-page، بی‌sync).
- **✅ نوار ابزارِ نیتیوِ excalidraw پنهان شد** (پولیشِ ۹٫۱، تاییدِ مالک ۱۴۰۵/۰۶/۱۲): `HamboomCanvas` با `hideNativeUI`
  رندر می‌شود (لمسِ M1ِ دوم، با CSS نه zenMode). چون فوترِ زوم/undoِ نیتیو هم رفت، `ZoomControl`ِ **خودِ canvas-core**
  (reuse) وصل شد (`applyZoom`/`fitToScreen` با `zoomAroundCenter`/`zoomStep`) و با CSSِ اپ به **bottom-end** برده شد تا
  با نوارِ عمودیِ center-start تصادم نکند؛ undo با `Ctrl+Z`.
- **★ کاملیتِ نوار (بیضی/لوزی/خط):** چون chromeِ نیتیو رفت، ابزارهایی که فقط آنجا بودند نباید گم شوند. «شکل» و
  «کانکتور» **فلای‌اوتِ واریانت** دارند (از ۱۴۰۵/۱۰/۰۵ یکی و مشترک، در `tool-flyout.tsx`): کانکتور→پیکان/خط، و شکل→هشت شکل؛
  [`board-shapes.ts`](src/board/board-shapes.ts) می‌داند کدام مالِ موتور است و کدام مالِ `PolygonTool`ِ `canvas-core`.
  **سمتِ اپ، بی‌لمسِ M1** — `setActiveTool`ِ نیتیو + `shapeKindRef`/`connectorKindRef` (تا انتخابِ بعدی همان
  واریانت را بزند؛ کلیدِ R همیشه مستطیل است). خط با pointsِ سالم سینک می‌شود (codec spread-based؛ `line→shape` در نگاشتِ M1).
- **★ لیزر:** ابزارِ موتور `setActiveTool("laser")` (اینرت)، و دنباله از `onPointerUpdate`ِ صحنه‌ای به‌صورت
  `emitEphemeral({kind:"laser"})`. **رندرِ لیزر (محلی و همتا) روی همان روکشِ قلم** با `redrawOverlay`ِ یکپارچه
  (peer.ephemeral + قلم + لیزرِ خودم؛ یک `clearRect`)، رنگِ کاربر. ⚠️ **به رندرِ لیزرِ نیتیوِ موتور تکیه نکن** — با
  رویدادِ مصنوعی نمی‌آید (تله‌ی M1) و رفتارش با ابزار فرق می‌کند؛ لیزرِ محلی را خودت بکش (متقارن با همتا، قابلِ‌اثبات).
  ⚠️⚠️ **کانالِ ephemeral (استروکِ زنده/لیزر) اولین بار همین‌جا end-to-end با سرورِ واقعی اثبات شد** (سرور از M2 relay
  می‌کرد ولی هیچ‌وقت peer-to-peer دیده نشده بود؛ با console-probe + pixel-detector در دو تب).
- **★ استروکِ زنده‌ی قلمِ همتا هم رندر می‌شود:** `redrawOverlay` علاوه بر لیزر، `kind:"draw-stroke"` را هم می‌کشد
  (رنگ/عرضِ **خودِ استروک**؛ عرض × zoom چون در واحدِ صحنه است). draw-tool از قبل ephemeral را emit می‌کرد؛ فقط رندرِ
  گیرنده نبود. پس همتا هم استروکِ **زنده** (روکش) هم **نهایی** (صحنه) را می‌بیند. اثبات: روکشِ tab-1 حین استروکِ seed alpha=۲۵۵.
- **viewer:** نوار ابزار/پالت/روکش فقط برای **ویرایشگر** رندر می‌شوند (`ZoomControl` برای همه — ناوبری است)؛
  `selectTool` هم edit-toolها را برای readOnly گیت می‌کند.

## ★ نوارِ چیزِ انتخاب‌شده و راست‌کلیک (۱۴۰۵/۱۰/۰۵، تاییدِ مالک)

[`SelectionLayer`](src/board/SelectionLayer.tsx) همه را به هم وصل می‌کند؛ [`SelectionBar`](src/board/SelectionBar.tsx) نوار است، [`BoardContextMenu`](src/board/BoardContextMenu.tsx) منو، و
[`selection-style.ts`](src/board/selection-style.ts) می‌گوید انتخاب چه ظاهری دارد و چطور عوض شود. **فقط `apps/web`**.

- **نوار فقط چیزی را نشان می‌دهد که همه‌ی انتخاب‌شده‌ها دارند**؛ مقدارِ ناهمسان `null` است (رنگین‌کمان یا «—»)، و آنچه مشترک نیست اصلاً نمی‌آید. رنگِ نوشته‌ی استیکی دکمه ندارد، چون از رنگِ خودش می‌آید.
- ★ **کارهای منو مالِ خودِ موتورند، با کلیدِ ساختگی** ([`engine-keys.ts`](src/board/engine-keys.ts)): تکثیر، گروه، قفل، جلو و عقب، و حذف. `ContextMenu`، `duplicateElements` و `deleteElements`ِ `canvas-core` مالِ دمو‌اند و متنِ داخلِ شکل و
  پیکانِ وصل را درست نمی‌برند. گزینه‌ی تازه اول باید واقعی باشد.
- **راست‌کلیک را موتور می‌فهمد** (چه چیزی زیرِ ماوس است، و نگه‌داشتنِ انگشت): `state.contextMenu` که عوض شود منوی ما باز می‌شود و مالِ خودش با CSS پنهان است. ⚠️ آن شیء تا کلیکِ بعدی می‌مانَد، پس فقط **شیءِ تازه** منو باز می‌کند؛
  و `cursorButton` بعد از راست‌کلیک روی «پایین» می‌مانَد، پس `usePressed` خودش گوش می‌دهد.
- ⚠️ **موتور بعد از `updateScene` متن را از نو نمی‌چیند.** اندازه‌ی نوشته از [`text-layout.ts`](src/board/text-layout.ts) رد می‌شود که همان چیدنِ خودِ موتور را با `convertToExcalidrawElements` صدا می‌زند.
- **کپی و چسباندن** ([`board-clipboard.ts`](src/board/board-clipboard.ts)): موتور متن را **خودش** در حافظه‌ی سیستم می‌نویسد و فقط وقتی نتواند آن را در رویداد می‌گذارد؛ متنِ داخلِ رویداد یعنی شکست، نه موفقیت.
- **یک کار، یک `Ctrl+Z`:** تغییری که چیزی را عوض نمی‌کند همان آرایه را برمی‌گردانَد و نوشته نمی‌شود، وگرنه واگردِ بی‌اثر می‌سازد.
- ⚠️ **جای جعبه‌ها ([`Floating`](src/board/Floating.tsx)) پیکسل از چپ است**، ولی `inset-inline-*`ِ یک عنصر را جهتِ **خودش** معلوم می‌کند نه جهتِ پدرش؛ جعبه راست‌به‌چپ است، پس مبدأش `inset-inline-end` است. jsdom این را نمی‌بیند؛ نگهبانش `selection-bar.spec.ts`.
- در تستِ مرورگر بینِ دو کلیک روی نوار مکث لازم است: تغییرهای نزدیک‌تر از ۱۴۰ms یک ژست‌اند.
- ★★ **نوشته‌ی داخلِ مثلث و ستاره** ([`polygon-text.ts`](src/board/polygon-text.ts) خالص، [`use-polygon-text.ts`](src/board/use-polygon-text.ts) وصل به موتور): موتور متنِ داخلِ شکل را فقط برای مستطیل، بیضی و لوزی دارد. این‌جا شکل و نوشته یک **گروهِ دوتایی**‌اند
  و برای کاربر یک چیز: نوار یک شکل می‌بیند و «باز کردن گروه» نمی‌آید. هزینه‌اش: شکلِ نوشته‌دار فقط به تناسب بزرگ می‌شود، و نوشته‌ی بلندتر از شکل بیرون می‌زند (مستطیل خودش بزرگ می‌شود، این‌ها نه).

## ★ چیدمانِ رابط — بوردِ تمام‌صفحه + منوی ⋯ + سایدبار (پیش‌فاز ۱۱)

سه پالایشِ رابط، **فقط `apps/web`** (صفر لمسِ M1/M2/shared-types، صفر ADR؛ همه reuse). ★ لیستِ منو **پیش از ساخت**
به تاییدِ مالک رسید (هر آیتم یک قابلیتِ واقعی).

- **بومِ تمام‌صفحه:** `.board-shell` = `position: fixed; inset: 0` (z-۲۰) — کلِ ویوپورت را می‌گیرد و هدرِ سراسری/پدینگِ
  `app-main` را می‌پوشاند، **بی‌دست‌زدن به `RootLayout`** (خودکفا، بی‌side-effectِ سراسری). بوم و همه‌ی کنترل‌ها داخلِ
  `.board-canvas`ِ `position:relative` شناورند.
- **خوشه‌ی کنترل (`.board-chrome`):** بالا-شروع، z-۱۲ (بالای روکش‌های canvas-core: نوار/زوم=۶، مکان‌نما=۷، context-menu=۱۰).
  بازگشت به داشبورد + **عنوان (کلیک = تغییرِ نامِ درجا، مثلِ «Click to rename» میرو)** + نشانگرِ وضعیت (نقطه‌ی رنگی +
  متنِ کوتاه) + دکمه‌ی `⋯`. نوتیسِ خطا شناور شد (`.board-notice--float`، وسطِ بالا با `inset-inline:0 + margin auto`).
- **منوی ⋯ ([`BoardMenu.tsx`](src/board/BoardMenu.tsx)):** فقط قابلیت‌های **واقعی** (خروجی از M7 فاز ۳ آمد و تاریخچه از فاز ۵؛ اشتراک‌گذاری از ۱۴۰۵/۱۰/۰۷ دکمه‌ی خودش را بیرونِ منو دارد) و **نه ★** (به‌خواستِ مالک). تکثیر و قالب از M7 فاز ۴ واقعی‌اند، ولی جایشان داشبورد است: هر دو بوردِ **دیگری** می‌سازند. استایل از `.card-menu`ِ
  `BoardCardMenu` reuse. آیتم‌ها:
  - **نمایش (محلی، هم‌گام‌نمی‌شود):** شبکه (پایین، «شبکه‌ی پس‌زمینه») · چسبیدن (`objectsSnapModeEnabled`) با
    `updateScene({appState}, captureUpdate:"NEVER")` · مکان‌نمای همکاران (فقط گیتِ رندرِ `PeerCursors`؛ نوارِ حضور همیشه
    هست). ⚠️ `appState` اصلاً sync نمی‌شود (فقط `elements`)، پس این‌ها per-user اند — عمدی و صادقانه برچسب‌خورده.
  - **ویرایش (ویرایشگر+):** واگرد/ازنو از `undoScopeRef` (= `adapter.undo`، **همان مسیرِ `Ctrl+Z`** که خودش
    `flushRemote` می‌زند). صفر منطقِ نو.
  - **بورد:** تغییرِ نام (`useRenameBoard`→`PATCH /boards`، ویرایشگر+، از عنوان یا منو) · حذف (`useTrashBoard`→`DELETE
    /boards`→بازگشت به داشبورد، فقط owner، با confirm). گیتِ نقش از `board.data.myRole`.
  - **خروجی (همه‌ی نقش‌ها، M7 فاز ۳):** [`ExportPanel`](src/board/ExportPanel.tsx) جای منو باز می‌شود (فرم است، پس `role="dialog"` نه `menu`).
    [`board-export.ts`](src/board/board-export.ts) کدِ خروجی را با `import()` می‌گیرد؛ ⚠️ از `@hamboom/canvas-core/export` فقط **نوع** را استاتیک import کن،
    وگرنه ۶۸KB فونت واردِ chunkِ ورودی می‌شود (تستِ E2E قرمز می‌شود). هشدارِ کاهشِ وضوح و تصویرِ نرسیده داخلِ خودِ پنل می‌مانَد، نه در نوتیسِ ۴ثانیه‌ای.
  - **تاریخچه (ویرایشگر+، M7 فاز ۵، [ADR-077](../../ARCHITECTURE_DECISIONS.md#adr-077)):** [`VersionsPanel`](src/board/VersionsPanel.tsx) فهرست و ثبت، [`VersionPreview`](src/board/VersionPreview.tsx) یک
    `<dialog>` با بومِ دومِ فقط‌خواندنی، [`board-versions.ts`](src/board/board-versions.ts) محاسبه‌ی تفاوت. بازگردانی همان `emitElementChanges` است **بدونِ `gestureId`** ⇒ یک `Ctrl+Z`ِ جدا؛ `emit` فقط سند را می‌نویسد، پس
    بومِ همین تب را `BoardPage` خودش می‌رسانَد. ⚠️ بومِ دوم باید منتظرِ اولین `onChange` بماند: موتور api را پیش از صحنه‌ی اولیه‌ی **خالیِ** خودش می‌دهد و آن صحنه محتوای زودتر را پاک می‌کند.
    ⚠️ میان‌برهای `window` وقتی `dialog[open]` هست کاری نمی‌کنند، وگرنه کلیدِ داخلِ پیش‌نمایش ابزارِ بوردِ زنده را عوض می‌کند.
- **دکمه‌ی اشتراک‌گذاری (فقط مالک، M7 فاز ۶، [ADR-078](../../ARCHITECTURE_DECISIONS.md#adr-078)؛ از ۱۴۰۵/۱۰/۰۷ بیرونِ منوی ⋯):** [`ShareButton`](src/board/ShareButton.tsx) در `.board-corner`، گوشه‌ی بالا-پایان، کنارِ حاضران
  (تا ۶۰۰ پیکسل فقط آیکون است، و تا ۹۰۰ پیکسل حاضران زیرِ ردیفِ بالا می‌روند)، [`SharePanel`](src/board/SharePanel.tsx) را باز می‌کند؛ منطقش در [`board-sharing.ts`](src/board/board-sharing.ts) است. حالتِ دسترسی با
  **دکمه** ذخیره می‌شود نه با خودِ انتخاب، و پیامدش پیش از ذخیره نوشته می‌شود. سرور توکن را فقط هنگامِ ساختن می‌دهد؛ پنلی که بسته و باز شود فقط می‌تواند لینکِ تازه بسازد.
- **شبکه‌ی پس‌زمینه ([`BoardGrid.tsx`](src/board/BoardGrid.tsx)، [`board-grid.ts`](src/board/board-grid.ts)):** canvasِ خودمان **زیرِ** بومِ شفاف (`HamboomCanvas transparent`)، پس زمینه‌ی سفید را هم همین می‌کشد. فقط برای دیدن است؛
  پیش‌فرض روشن، و انتخابِ هر کس روی همان دستگاه می‌مانَد (`hb.board-grid`). ⚠️ `gridModeEnabled`ِ موتور را روشن نکن: همه‌چیز را به خانه‌های ۲۰ پیکسلی می‌چسباند. ⚠️ کلاسش `.canvas-grid` است؛ `.board-grid` فهرستِ بوردهای داشبورد است.
- **`Esc` در پنل‌ها** از [`use-escape.ts`](src/board/use-escape.ts) روی `window` می‌آید و فقط **آخرین پنلِ بازشده** را می‌بندد، نه از `onKeyDown`ِ پنل: مرورگر فوکوس را از دکمه‌ای که حینِ کار غیرفعال می‌شود برمی‌دارد.
- **گالریِ «بوردِ جدید» ([`NewBoardDialog.tsx`](src/dashboard/NewBoardDialog.tsx)، M7 فاز ۴):** `<dialog>`ِ بومی، اول «بوردِ خالی» بعد قالب‌ها، و بعد از ساخت
  **همان بورد باز می‌شود** (برای بوردِ خالی هم). فهرست از `GET /templates` می‌آید ولی تصویرها با `import.meta.glob` **داخلِ باندل**‌اند
  ([`template-thumbnails.ts`](src/dashboard/template-thumbnails.ts))، پس نه انبار می‌خواهند نه میزبانِ دیگر. قالبِ بی‌تصویر با نامش نشان داده می‌شود، نه با قابِ شکسته.
  ⚠️ jsdom `showModal` ندارد؛ بدلش در `src/test-setup.ts` است، کنارِ پاک‌سازیِ هر فایلِ تست (گیت همه را در یک فرایند اجرا می‌کند و کتابخانه فقط یک بار ثبتش می‌کرد).
- **★ صفحه‌ی اول (۱۴۰۵/۱۰/۰۷):** ردیفِ [`QuickStart`](src/dashboard/QuickStart.tsx) و همان گالری یک منطق دارند ([`use-new-board.ts`](src/dashboard/use-new-board.ts)) و یک فهرست ([`BoardChoices.tsx`](src/dashboard/BoardChoices.tsx))؛ توضیحِ قالب‌ها و «تلاشِ دوباره» فقط در گالری است.
  - **تصویرِ کارت از همین دستگاه می‌آید، نه از سرور** (`thumbnailUrl` همیشه `null` است). [`watch-board-preview.ts`](src/board/watch-board-preview.ts) آن را وقتی کار آرام گرفت، تب پنهان شد یا کاربر از بورد بیرون رفت می‌سازد و [`board-previews.ts`](src/board/board-previews.ts) در IndexedDB نگه می‌دارد (۲۰۰ تای آخر).
    ⚠️ کلیدش شناسه‌ی کاربر را هم دارد و «خروج» همه را پاک می‌کند. خطای انبار یعنی «تصویر ندارد»، نه خطای صفحه.
  - **ترتیب و «آخرین تغییر» از `last_activity_at` است** که `apps/realtime` با هر تغییرِ کاربر می‌نویسد. ⚠️ `staleTime: 0` روی `useBoards` عمدی است: با کشِ نیم‌دقیقه‌ایِ اپ، کسی که از بورد برمی‌گشت ترتیبِ قبلی را می‌دید.
  - **فهرست ۵۰ تا ۵۰ تا می‌آید** (`nextCursor`) و «نمایشِ بوردهای بیشتر» بقیه را می‌آورد. ⚠️ `useMoreBoards` اول همان صفحه‌ها را تازه می‌کند: ترتیب با کارِ همکار عوض می‌شود و بی این، بوردی که همین حالا بالا رفته در هیچ صفحه‌ای نبود.
  - ⚠️ عرضِ ۱۷۶۰ (`.dashboard-layout--wide`) و فهرستِ جمع‌شده‌ی گوشی (`.folder-nav--boards`) فقط مالِ همین صفحه‌اند؛ پنلِ ادمین همان کلاس‌های پایه را دارد.
- **نمای اولِ بورد (`showFirstContent` در `BoardPage`):** بارِ اول که محتوا می‌رسد کلِ بورد در نما جا می‌شود، مگر کاربر از قبل دست به بوم زده باشد. ⚠️ محتوا دو راه دارد:
  از IndexedDB با `replaceDocument`، و در اولین بازکردن از سرور با `applyRemoteChanges` (سوکت دیرتر از بوم وصل می‌شود)؛ گیتِ یک‌باره روی **هر دو** است.
  `CONTROL_INSETS` جای کنترل‌های شناور را کم می‌کند و دکمه‌ی «جا شدن» هم همان را به کار می‌برد.
- **سایدبارِ داشبورد ([`FolderNav.tsx`](src/dashboard/FolderNav.tsx)):** فقط نظم — آیکون‌های خطیِ تک‌رنگِ **هم‌تراز**
  (`.nav-item__icon`/`.nav-item__label`) جای ایموجیِ درون‌متن + برچسبِ بخشِ **«فضاها»** + سرتیترِ تیمِ روشن‌تر +
  تورفتگیِ فولدر. ⚠️ **بدونِ `letter-spacing`** روی برچسبِ فارسی (خطِ متصل می‌شکند). صفر فیچرِ نو.
- ⚠️ **screenshot در این محیط time-out می‌کند** (بومِ excalidraw روی GPU composite)؛ اثباتِ رابط با اندازه‌گیریِ
  `getBoundingClientRect` + کلیکِ واقعی + `read_network_requests` انجام شد، نه صرفاً چشمی.

## ★ کامنت و منشن (M7 فاز ۶، [ADR-074](../../ARCHITECTURE_DECISIONS.md#adr-074)/[ADR-078](../../ARCHITECTURE_DECISIONS.md#adr-078))

- **سنجاق‌ها ([`CommentPins`](src/board/CommentPins.tsx)) React‌اند، نه عنصرِ بوم.** جایشان از [`comment-anchor.ts`](src/board/comment-anchor.ts) می‌آید و با [`scene-signal.ts`](src/board/scene-signal.ts) دوباره
  کشیده می‌شوند. ⚠️ هر راهِ تازه‌ای که صحنه را عوض کند باید `sceneSignal.notify()` بزند، وگرنه سنجاق سرِ جای قبلی می‌مانَد تا چیزِ دیگری صفحه را دوباره بکشد. نبودنش معمولاً **دیده نمی‌شود**، چون حضورِ همکار و «ذخیره شد» هم همین کار را می‌کنند؛ تستِ E2E برای همین در آن قدم فقط خودِ تغییر را به مهمان می‌رسانَد. `getSceneElementsIncludingDeleted` عمدی است.
- **خبرِ زنده ([`comment-news.ts`](src/board/comment-news.ts)):** رویدادِ بی‌محتوا ⇒ خواندنِ دوباره از api، حداکثر هر ۵ ثانیه؛ و یک بار بعد از هر اتصالِ دوباره.
- **متن سه شکل دارد ([`comment-text.ts`](src/board/comment-text.ts)):** ذخیره `<@شناسه>`، جعبه‌ی نوشتن `@نام`، صفحه فقط نام. نام‌ها در طولِ نوشتن ثابت می‌مانند تا هم‌نامِ تازه‌وارد جای کسی را که انتخاب شده نگیرد.
- **گفت‌وگوی باز در نشانی است** (`?thread=`)؛ «منشن‌های من» ([`src/mentions/`](src/mentions/)، `/inbox`) به همان می‌رسد. باز بودنِ گفت‌وگو یعنی خوانده شدنِ منشنش.
- ★★ **نشانی‌ای که خودش کلید است هرگز در مسیر یا پارامتر نمی‌آید.** لینکِ اشتراک `/s#<توکن>` است ([`SharedLinkPage`](src/board/SharedLinkPage.tsx)) و مقصدِ بعد از ورود در `history.state`
  ([`return-to.ts`](src/auth/return-to.ts))، چون nginx هم نشانی و هم `Referer` را لاگ می‌کند. `RequireAuth returnHere` فقط روی صفحه‌هایی که دکمه‌ی «خروج» ندارند.
- **دسترسی که برداشته شود** (۴۰۳/۴۰۴ِ `rt-token`) صفحه‌ی باز را هم می‌بندد: `token()`ِ ترابری از [`use-board.ts`](src/board/use-board.ts) می‌خواهد بورد را دوباره بپرسد، و با `refused` اتصال هم قطع می‌شود. سوکت خودش بسته نمی‌شود.
  ⚠️ پرس‌وجویی که **داده ندارد** را باطل نکن: از «خطا» به «در حالِ خواندن» برمی‌گردد، بوم دوباره ساخته می‌شود و صفحه تا ابد می‌پرد (تا ۱۴۰۵/۱۰/۰۵ همین بود).

## ★ دعوتِ تیم و خروج (M7 فاز ۷، [ADR-080](../../ARCHITECTURE_DECISIONS.md#adr-080))

- **لینکِ دعوت به خودِ دعوت‌کننده نشان داده می‌شود** تا بفرستد ([`TeamPage`](src/team/TeamPage.tsx))، در هر محیطی. همان [`LinkField`](src/LinkField.tsx)ِ پنلِ اشتراک‌گذاری است؛ با لینکِ تازه `key` هم عوض شود.
- **ساختنِ تیم در ریلِ داشبورد است** ([`FolderNav`](src/dashboard/FolderNav.tsx)) و با پلنِ رایگان هم کار می‌کند؛ فضای شخصی فقط یک عضو می‌پذیرد. گالریِ «بوردِ جدید» می‌پرسد بورد در کدام فضا ساخته شود.
- ★★ **«خروج» نشست را در سرور می‌بندد** (`sdk.auth.logout()`) و با `BroadcastChannel` تب‌های دیگرِ همین مرورگر را هم بیرون می‌بَرد. مقصد با **بارگذاریِ کامل** باز می‌شود، نه `navigate`، تا کش و سوکتِ
  کاربرِ قبلی نماند. تصویرِ کارت‌ها هم پاک می‌شود، با سقفِ یک ثانیه. ⚠️ نسخه‌ی آفلاینِ بوردها در IndexedDB **می‌مانَد**: پاک‌کردنش ویرایشِ نرسیده را از بین می‌بَرد.

## ★★ قطعیِ اتصال خروج نیست (۱۴۰۵/۱۰/۰۷)

- **فقط جوابِ سرور نشست را تمام می‌کند** (`isServerAnswer`ِ sdk). تا آن روز یک refreshِ بی‌جواب کسی را که وارد بود به فرمِ ورود می‌فرستاد.
- [`session.tsx`](src/auth/session.tsx) هنگامِ باز شدنِ صفحه چهار بار در ۷ ثانیه امتحان می‌کند، بعد `status="offline"` و کارتِ [`OfflineNotice`](src/auth/OfflineNotice.tsx)، بی‌آنکه نشانیِ صفحه عوض شود. `retry` و رویدادِ `online`ِ مرورگر از نو شروعش می‌کنند.
- ⚠️ **صفحه‌ی تازه‌ای که خودش `status` را می‌خواند باید `offline` را هم جواب بدهد**، وگرنه تا ابد «در حال بارگذاری» می‌مانَد. پشتِ `RequireAuth` لازم نیست.
- **جوابِ گم‌شده و دو تبِ هم‌زمان هم خروج نیستند:** کوکیِ قبلی ۳۰ ثانیه همان کوکیِ تازه را پس می‌گیرد ([ADR-081](../../ARCHITECTURE_DECISIONS.md#adr-081)). ⚠️ بعد از آن تلاشِ دوباره با کوکیِ مصرف‌شده نشست را می‌سوزاند، پس refresh را با مهلت رها نکن و دو تا را عمداً با هم نفرست.

## ★ پرداخت و اشتراک (M4 فاز ۹)

`src/billing/`: [`PricingPage`](src/billing/PricingPage.tsx) (**عمومی**) ·
[`TeamBillingPage`](src/billing/TeamBillingPage.tsx) (اشتراک + سنجه‌ی مصرف + خرید + فاکتور) ·
[`PaymentResultPage`](src/billing/PaymentResultPage.tsx) · [`billing-queries`](src/billing/billing-queries.ts).

- ⚠️⚠️ **هیچ مسیرِ SPA زیرِ `/billing` نیست.** آن پیشوند کاملاً مالِ api است و در
  [`vite.config.ts`](vite.config.ts) پروکسی می‌شود؛ یک صفحه‌ی SPA با آن نام اصلاً به مرورگر
  نمی‌رسد. پس: `/pricing` و **`/payment/result`** (مقصدِ ریدایرکتِ callback هم در api به همین
  عوض شد).
- ★★ **صفحه‌ی بازگشت از درگاه `RequireAuth` ندارد** — بازگشت یک **بارگذاریِ سردِ صفحه** است و
  توکنِ دسترسی فقط در حافظه بوده؛ با گارد، کاربر پیش از بازسازیِ نشست به `/login` می‌پرد و فکر
  می‌کند پولش گم شده. و **تسویه آن‌جا انجام نمی‌شود** — سرور در callback قبلاً کرده؛ اگر آن‌جا
  بود، کاربری که تبَش را بست هرگز سرویسش را نمی‌گرفت.
- ★★ **کلیدِ `Idempotency-Key` این‌جا ساخته می‌شود، یک‌بار به‌ازای هر ژستِ کاربر** — نه در sdk
  (کلیدِ تازه در هر call = بی‌کلید) و نه در سرور. دو کلیکِ پیاپی ⇒ **همان** فاکتور.
- **تومان در صفحه، ریال در فاکتور** (تصمیمِ مالک): `formatToman` برای قیمت و پیش‌نمایشِ خرید،
  `formatRial` برای جدولِ فاکتور. تبدیل فقط در لایه‌ی نمایش (P5).
- ⚠️ **سنتینلِ `-1` نوار نمی‌گیرد**: «۲ از نامحدود»، نه یک نوارِ پُر یا منفی.
- ★ خروج از اپ با `window.location.assign(redirectUrl)` است، نه روترِ SPA — مقصد بیرونی است.

⚠️ **`VITE_API_TARGET` باید در `apps/web/.env.local` باشد، نه `.env`ِ ریشه.** vite فقط `.env`ِ
خودِ اپ را می‌خواند؛ وگرنه پروکسی بی‌صدا سراغِ پیش‌فرضِ ۳۰۰۲ می‌رود و همه‌ی درخواست‌ها ۵۰۰ می‌شوند
در حالی که api سالم بالا است.

## ⚠️ فریمِ مختصاتِ کلیک ≠ ویوپورتِ صفحه (فاز ۹)

در Browser paneِ این محیط، مختصاتِ کلیک در یک فریمِ **مقیاس‌شده** است (اندازه‌گیری‌شده:
۸۰۰×۷۶۱ در برابرِ ویوپورتِ ۹۶۱×۹۱۴) و کلیکِ `ref`-based هم تبدیل نمی‌کند. نتیجه: کلیک بی‌صدا
جای دیگری می‌نشیند و **دقیقاً شبیهِ باگِ رابط** به‌نظر می‌رسد. تبدیل:
`x * frameW / innerWidth` (عرضِ فریم را خروجیِ خودِ screenshot می‌گوید). با تبدیل، کلیکِ
**واقعی** کار می‌کند — `.click()`ِ برنامه‌ای فقط برای تشخیص است، نه اثبات.

## ★★ درسِ اندازه‌گیریِ بوم در مرورگر (فاز ۸٫۴)

اثباتِ رفتارِ بوم دو تله دارد که هر دو وقتم را گرفتند:
- **رویدادهای pointerِ مصنوعی را excalidraw دسته می‌کند:** ۲۰ `pointermove`ِ dispatch‌شده فقط ~۲ onChange دادند
  (رندرِ داخلیِ rAF). برای سنجشِ نرخِ واقعی باید از درگِ **ابزارِ واقعی** (رویدادِ trusted) استفاده کرد.
- **Fast Refresh افکتِ `useEffect([deps])` را با depهای ثابت اجرا نمی‌کند** — پس بعد از ویرایشِ کد، اندازه‌گیری
  با کدِ **کهنه** انجام می‌شود مگر صفحه **کامل reload** شود. (ابزارگذاریِ موقتِ شمارنده حقیقت را نشان داد.)

## ★★ ADR-028 حل شد — تجربی (فاز ۸٫۴)

الگوی امنِ StrictMode (apiِ onReady در **state** + اشتراک در `useEffect([api])`) در مرورگر با
**بومِ واقعی زیر StrictMode** اثبات شد: رسم همگام شد، پنلِ استایلِ excalidraw روی انتخاب باز شد،
و `Ctrl+Z` کار کرد — هیچ‌کدام «مرده» نماند. ریسکِ ثبت‌شده‌ی ADR-028 بسته است.

## فولدر + سطلِ بازیافت (فاز ۸٫۳)

- **سطلِ بازیافت یک افزوده‌ی کوچکِ api خواست:** `GET /boards` مسیرِ `deleted_at IS NULL` را سفت‌کد کرده بود —
  هیچ راهی برای *لیست‌کردنِ* بوردهای حذف‌شده نبود (`remove`/`restore` بود، «دیدنِ سطل» نه). `?trashed=true`
  اضافه شد: پیش‌بندِ حذف برعکس + گیتِ **owner** (مثلِ `assertDeletedBoardOwner`)، نقشِ سطل همیشه `owner`.
  `trashed?` هم به فیلترِ `sdk`. ⚠️ **`shared-types` دست‌نخورد** — `BoardSummary` همان است (سطل فیلد جدید نخواست).
- **فولدر team-first (بدونِ فیلترِ teamId):** فولدرها per-team اند و `BoardSummary` تیم را **ندارد**. `FolderNav`
  برای هر تیمِ نشست فولدرها را می‌گیرد؛ منوی جابه‌جایی (`BoardCardMenu`) `boards.get` می‌زند تا `teamId` (+ فولدرِ
  فعلی) را بگیرد و فقط فولدرهای **همان تیم** را پیشنهاد دهد (جابه‌جاییِ بین‌تیمی را api رد می‌کند).
- **حذفِ فولدر نرم است:** بوردهای داخلش پاک نمی‌شوند و در «همه‌ی بوردها» می‌مانند (به مالکشان نمی‌خورد).
- **منطقِ انتخاب→فیلتر خالص و تست‌دار است** ([`selection.ts`](src/dashboard/selection.ts)) — نگاشتِ
  همه/نشان/سطل/فولدر به `BoardsFilter` بیرونِ React، پس قابلِ تستِ واحد (trash با شکستِ عمدی قرمز شد).
- ⚠️ **فرمِ تک‌inputی نباید فقط به Enter تکیه کند** — دکمه‌ی submit (✓) هم دارد (دسترسی‌پذیری + لمس + اتوماسیون).

## ★ اجرای محلیِ کاملِ زنجیره

⚠️ **پورت‌های این بلوک مالِ M3‌اند و روی این ماشین جابه‌جا شده‌اند** (رنجِ excludedِ ویندوز): امروز postgres **۵۵۴۴** · redis
**۷۶۰۰** · minio **۱۵۹۰۰** · api **۱۵۴۰۲** · realtime **۱۵۴۰۱**. منبعِ حقیقت `.env`ِ محلی و بخشِ پورت‌های
[CLAUDE.mdِ ریشه](../../CLAUDE.md) است، نه عددهای پایین (یافته‌ی بازبینیِ M6 ۹٫۴).

```bash
pnpm db:up                                   # postgres 5544 + redis 7379 + minio 9600 (پورت‌ها در .envِ محلی)
APP_ENV=local node --env-file-if-exists=.env apps/api/src/server.ts            # api روی 3410 (SMS mock → کد در لاگ)
RT_PORT=3001 APP_ENV=local node --env-file-if-exists=.env apps/realtime/src/main.ts  # realtime روی 3001 (برای بورد، ۸٫۴)
pnpm --filter @hamboom/web dev               # web روی 15380، پروکسی به VITE_API_TARGET، WS به 3001
```

- **بورد (۸٫۴) به هر سه نیاز دارد:** api (rt-token) + realtime (WS، `VITE_RT_URL` پیش‌فرض `ws://127.0.0.1:3001`) + web.
  realtime به **Redis** هم نیاز دارد — اگر «خطای اتصالِ Redis» داد، نکته‌ی پورتِ ۷۳۷۹ در [CLAUDE.mdِ ریشه](../../CLAUDE.md) را ببین.
- **تستِ دو-تبِ همگام:** یک بورد بساز، `/b/<id>` را در **دو تب** باز کن، در یکی رسم کن → در آن یکی زنده دیده می‌شود.
- ⚠️ **کوکیِ refresh مسیرِ `/auth` دارد** — پروکسیِ dev **نباید rewrite کند** وگرنه مرورگر کوکی را برنمی‌گردانَد؛
  `baseUrl`ِ sdk هم `""` است. و **مسیرهای SPA مفردند** (`/team`، `/b`) تا با پیشوندهای پروکسیِ api (`/teams`، `/boards`) تصادم نکنند.

## دستورات

```bash
pnpm --filter @hamboom/web dev         # سرورِ dev روی 15380
pnpm --filter @hamboom/web typecheck
pnpm --filter @hamboom/web lint
pnpm --filter @hamboom/web test
pnpm --filter @hamboom/web build       # tsc --noEmit سپس vite build

# ★★ E2E — شش مجموعه، **هر کدام پیکربندیِ خودش** (specِ تازه باید در testMatchِ دقیقاً یکی باشد — M6 ۹٫۴)
pnpm --filter @hamboom/web test:e2e        # ۸٫۱ — پنل؛ دو سرورِ **dev** را خودش بالا می‌آورد (فقط panel.spec.ts)
pnpm --filter @hamboom/web test:e2e:transfer # M7 ۱٫۲ — «ردِ ادعا»؛ api و vite ِ خودش
pnpm --filter @hamboom/web test:e2e:bundle   # M7 ۳ تا ۷ — خروجی، قالب، تکثیر، تاریخچه، کامنت و لینک با دو کاربر، دعوتِ تیم، خروج، نوار ابزار در سه اندازه‌ی صفحه، نوارِ انتخاب و راست‌کلیک (`selection-bar`)، شکل‌ها، قلم و سطرهای نوشته (`shapes-pen`)، شبکه، نامِ قاب و جای دکمه‌ی اشتراک‌گذاری (`board-view`)، صفحه‌ی اول (`dashboard`)، و قطعیِ اتصال (`connection-loss`)، روی باندلِ ساخته‌شده؛ api، realtime، انبارِ سخت‌گیر و `vite preview` ِ خودش (~۴۵ثانیه، بدونِ ایمیج)
#   یک spec: `… test:e2e:bundle templates` · قالب‌ها را خودش منتشر می‌کند (تا فاز ۳ نامش `test:e2e:export` بود)
#   ⚠️ این سه (`test:e2e`، `:transfer`، `:bundle`) هم‌زمان اجرا نشوند: یک `.fixtures.json` دارند
# سه‌تای زیر **استکِ productionِ محلی** را از قبل بالا می‌خواهند (E2E_COMPOSE_ENV_FILE / E2E_COMPOSE_PROJECT)
pnpm --filter @hamboom/web test:e2e:p2     # ۸٫۳ — P2 روی باندلِ ساخته‌شده پشتِ nginx + کنترلِ مثبت
pnpm --filter @hamboom/web test:e2e:csp    # ۸٫۵ — اندازه‌گیریِ CSP: ۹ پالیسی، دو کنترل، یک خودآزمون
pnpm --filter @hamboom/web test:e2e:assets # ۸٫۶ — زنجیره‌ی تصویر: پنج حلقه + شکستنِ عمدی، روی انبارِ **سخت‌گیر**
#   ★★ انبار باید از پشتِ `e2e/storage-cors-proxy.ts` بیاید (CORSِ اندازه‌گیری‌شده‌ی آروان؛ خودِ playwright بالا می‌آوردش):
#      `S3_ENDPOINT`ِ استک = http://host.docker.internal:15977 · `STORAGE_PROXY_UPSTREAM` = MinIOی هاست.
#      مستقیم روی MinIO این سنجه **قرمز** می‌شود («انبار سخت‌گیر نیست») — عمداً: MinIO با خودِ باگِ ۸٫۶ هم سبز می‌مانْد.
```

> **پورتِ dev = 15380** (بیرونِ بازه‌ی dynamic portِ ویندوز؛ مثلِ canvas-core=15180،
> canvas-sync=15280). هوکِ `predev` با `check-dev-port.mjs` بررسی‌اش می‌کند.

## ★ پنلِ ادمین — `/panel` (M6 فاز ۳، [ADR-065](../../ARCHITECTURE_DECISIONS.md#adr-065)/[ADR-066](../../ARCHITECTURE_DECISIONS.md#adr-066))

`src/panel/`: [`PanelLayout`](src/panel/PanelLayout.tsx) (ریلِ ناوبری با همان کلاس‌های `folder-nav`/`nav-item`) ·
[`PanelHome`](src/panel/PanelHome.tsx) («کیستم» + step-up) · [`PanelAudit`](src/panel/PanelAudit.tsx) (ممیزی، فاز ۴) · `PanelUsers`/`PanelUser`/`PanelTeam` (فاز ۵) · [`PanelTable`](src/panel/PanelTable.tsx) (جدولِ پایه، مشتقِ
`invoice-table`) · [`panel-queries`](src/panel/panel-queries.ts) (`sdk.admin.*`، کلیدهای `["admin", …]`).

- ★★ **تنها `React.lazy`ِ اپ.** هر دو صفحه از **یک** ماژول (`panel-chunk.ts`) lazy می‌شوند ⇒ یک chunk (~۴٫۴KB).
  اندازه‌گیریِ ۳٫۶ روی chunkِ ورودی: **+۷۲۳ B** برای خودِ پنل (route + دو `lazy` + `Suspense` + `RequireStaff`؛
  معیار < ۱KB) و +۴۲۶ B برای لینکِ سایدبار و متنِ «۳۰ روز» که مالِ ورودی‌اند. گاردها **بیرونِ** chunk‌اند.
- **مسیرِ SPA `/panel` است، نه `/admin`** — آن یکی پیشوندِ API است و در dev/nginx پروکسی می‌شود (همان
  قاعده‌ی `/pricing`≠`/billing`).
- [`RequireStaff`](src/auth/RequireStaff.tsx) فقط `User.isStaff`ِ نشست را می‌خوانَد و غیرِ staff را با `Navigate` به
  داشبورد برمی‌گردانَد (کارت نه — برای اینکه در chunkِ ورودی کوچک بماند). **راحتیِ UI** است؛ گیتِ واقعی
  `requireStaff`ِ سرور است (۴۰۳ از DB در هر درخواست). لینکِ «پنلِ ادمین» در سایدبارِ داشبورد (`FolderNav`، بخشِ
  «مدیریت») فقط با `isStaff`.
- **step-up:** «درخواستِ کد» → `POST /admin/step-up/request` (کد به شماره‌ی خودِ staff، mock در dev = لاگِ api) →
  کد → `verify` → `stepUpVerifiedAt` تازه در کشِ `adminMe` (بدونِ refetch). «تازه بودن» را سرور تصمیم می‌گیرد (۴۲۸
  `STEP_UP_REQUIRED` روی عملِ مخرب)؛ رابط عددِ پنجره را **نمی‌خوانَد** (۴۲۸ آن را در `details.stepUpSeconds` می‌فرستد، ولی تصمیم همیشه مالِ سرور است).
- **صفحه‌بندیِ cursor — [`PanelAudit`](src/panel/PanelAudit.tsx) (فاز ۴٫۳):** `useInfiniteQuery` با `nextCursor`ِ سرور به‌عنوانِ
  `pageParam` (keyset، نه offset)؛ «بیشتر» صفحه‌ی بعد را می‌چسبانَد، `null` = پایان. فیلترِ پیشوندیِ action کلیدِ کوئری را
  عوض می‌کند و از نو شروع می‌شود. `ipMasked` همان‌طور که از سرور می‌آید — این صفحه IPِ کامل را نمی‌بیند. ⚠️ فرمِ فیلتر دکمه‌ی
  submitِ صریح دارد (درسِ ۸٫۳): Enter از ابزارِ مرورگرِ این محیط submit نکرد.
- **کاربران و تیم‌ها (فاز ۵):** [`PanelUsers`](src/panel/PanelUsers.tsx) (جست‌وجو؛ **POST**، عبارت در state نه URL — ۵٫۵: شماره در تاریخچه/لاگ نمی‌نشیند) ·
  [`PanelUser`](src/panel/PanelUser.tsx) (جزئیات، «نمایشِ کامل»ِ شماره = POSTِ ممیزی‌شده، **تعلیق/رفعِ تعلیق**، تیم‌ها، بوردها با
  «بازکردن (فقط‌خواندنی)» = همان `/b/:id` با نقشِ viewerِ staff) · [`PanelTeam`](src/panel/PanelTeam.tsx) (سقف/مصرفِ گیتِ ظرفیت) ·
  [`StepUpForm`](src/panel/StepUpForm.tsx) (از خانه جدا شد). `STATUS_FA` در `status-fa.ts` (نه در فایلِ کامپوننت — Fast Refresh).
- ★★ **اولین عملِ مخرب — دو الگو (۵٫۲):** تاییدِ مخرب با `window.confirm` + دلیلِ اجباری (در `metadata`ی audit)؛ و
  **۴۲۸ در جا**: `STEP_UP_REQUIRED` همان `StepUpForm` را زیرِ عمل باز می‌کند، بعد از تایید staff **دوباره** می‌زند (confirm
  دوباره می‌آید — عمدی). `useSuspend`/`useUnsuspend` جزئیات را invalidate می‌کنند (شمارشِ نشست‌ها در summary نیست).
- ★ **نشستِ `suspended`** ([`session.tsx`](src/auth/session.tsx)): `onSessionEnded(reason)`ِ sdk با `USER_SUSPENDED` ⇒
  `status="suspended"` و [`SuspendedNotice`](src/auth/SuspendedNotice.tsx) در **هر سه** نقطه‌ی ورود (`RequireAuth`، `IndexRedirect`،
  `LoginPage`) — نه `Navigate` به `/login` (آن‌جا OTPِ بی‌صدا «کد فرستاده شد» می‌گوید و هرگز نمی‌آید؛ ۵٫۵ همین را در `/` گرفت).
  handler **پیش از** refreshِ اول وصل می‌شود تا علتِ همان refresh گم نشود.
- **پرداخت‌ها (فاز ۶، [ADR-068](../../ARCHITECTURE_DECISIONS.md#adr-068)):** [`PanelPayments`](src/panel/PanelPayments.tsx) (فهرستِ keyset با «بیشتر» + فیلترها
  **در state نه URL** — شناسه‌های مالیِ مشتری در تاریخچه/لاگ ننشینند؛ و «آشتی‌دهیِ دستی» با دو دکمه: فقط‌گزارش و واقعی) ·
  [`PanelPayment`](src/panel/PanelPayment.tsx) (payloadها در `<details>`ِ بسته؛ سه عملِ مخرب: verify/ابطال/استرداد). ★ دکمه‌ی ابطال با
  **`expireBlocked`ِ سرور** غیرفعال می‌شود، نه با محاسبه‌ی رابط (سقفش configی است — ADR-056). `PAYMENT_STATUS_FA`/`toman` در
  [`payment-fa.ts`](src/panel/payment-fa.ts) و `isStepUpRequired` در [`step-up.ts`](src/panel/step-up.ts) (سومین مصرف‌کننده آمد ⇒ از کامپوننت بیرون کشیده شد).
- **آمار و وضعیتِ سیستم (فاز ۷، [ADR-067](../../ARCHITECTURE_DECISIONS.md#adr-067)):** [`PanelStats`](src/panel/PanelStats.tsx) (KPI + سه نمودار + جدولِ پلن؛ پنجره‌ی ۷/۳۰/۹۰ در **state**، نه URL) ·
  [`PanelSystem`](src/panel/PanelSystem.tsx) (۸ چکِ زنده + پشتیبان + آشتی‌دهی + ساعت + پرچم‌های فقط‌خواندنی؛ **تازه‌سازیِ دستی** چون هر بار واقعاً probeِ شبکه می‌زند) ·
  [`BarChart`](src/panel/BarChart.tsx) **صفر dep** — رنگ از توکن‌های `--hb-*` (تمِ تیره مجانی)، tooltip با `<title>`ِ بومیِ SVG و صفر JS.
  ⚠️ **بدونِ `xmlns`**: JSXِ درون‌خطی لازمش ندارد و نوشتنش یک میزبانِ `http://…` به سورسِ runtime می‌آورد که گیتِ P2 قرمزش می‌کند.
  ★ زمان **از راست به چپ** می‌رود (قدیمی‌ترین سمتِ راست) — رابط فارسیِ native است؛ استثنای P6 مالِ **مختصاتِ بوم** است نه نمودار.
  ★★ **فرمت‌کننده‌ها از `@hamboom/i18n`** (ADR-024): `formatToman`/`formatJalaliShort`/`formatNumber`/`toPersianDigits` از قبل بودند و هر سه `Asia/Tehran` را **پین** می‌کنند — برخلافِ `fmtTime`ِ محلیِ بقیه‌ی پنل.
  ⚠️ رشته‌های `detail`ِ سرور ارقامِ **لاتین** دارند (آن‌جا لایه‌ی نمایش نیست) ⇒ تبدیل در خودِ نما با `toPersianDigits` (P6).
- اندازه‌گیریِ فاز ۷: chunkِ ورودی **+۵۱۴ B** (دو lazy + دو route + دو آیتمِ ناوبری)؛ chunkِ پنل ۳۱٬۴۹۵ → **۴۲٬۲۹۰** بایت؛ **صفر** میزبانِ خارجی در chunkِ ساخته‌شده.
- اندازه‌گیریِ فاز ۶: chunkِ ورودی **+۳۴۴ B** (دو lazy + دو route)؛ chunkِ پنل ۱۸٫۵ → **۳۰٫۱KB**.
- اندازه‌گیریِ فاز ۵: chunkِ ورودی **+۲٬۹۵۳ B** (سه route/lazy + کارتِ معلق + متدهای نوی sdk که در ورودی می‌نشینند)؛ chunkِ پنل ۷٫۶ → **۱۸٫۵KB**.
- ✅ یافته‌ی ۵٫۵ («خروج» کوکی را زنده می‌گذاشت) در M7 فاز ۷ بسته شد؛ بخشِ «دعوتِ تیم و خروج» بالا.
