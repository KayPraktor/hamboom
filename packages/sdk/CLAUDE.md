# CLAUDE.md — `@hamboom/sdk`

کلاینتِ typedِ REST برای [`apps/api`](../../apps/api/). **بخشِ فاز ۶ ماژول M3.**

★ **کلاینتِ نازکِ framework-agnostic:** فقط `fetch`ِ سراسری + DTOهای `@hamboom/shared-types`. `apps/web`
(فاز ۸) این را wrap می‌کند؛ خودِ sdk به React/DOM وابسته نیست.

**قبل از کار بخوان:** [PLAN §۵](../../PLAN.md) (قراردادِ API) · [`shared-types/src/api`](../shared-types/src/api/)
(DTOها + بدنه‌های درخواست) · [PROGRESS-M3 §فاز ۶](../../PROGRESS-M3-backend-api.md).

## خط قرمزها

1. ★ **همه‌ی typeها از `shared-types`** — پاسخ‌ها DTO، بدنه‌ها `*Body`. فقط envelopeهای api-محور
   (verify/me/access) این‌جا **ترکیبِ** DTOها هستند، نه بازتعریف. **هیچ تعریفِ موازیِ یک تایپِ shared-types.**
2. ★ **دورِ باطل ممنوع:** `@hamboom/api` را در `src` نمی‌بیند (گیتِ `sdkBoundaries`). با api فقط از راهِ HTTP
   حرف می‌زند، نه import. تستِ قراردادی (که `buildApp` را import می‌کند) عمداً **بیرونِ `src/`** است
   (`scripts/sdk-contract.ts`) تا گیتِ `src/**` نشکند.
3. ★ **لایه‌های سرور/UI/Yjs ممنوع:** storage/auth-core/assets، react/excalidraw، ydoc-schema/canvas —
   هیچ‌کدام. sdk فقط قراردادِ سیم را می‌داند.
4. ★ **access token در حافظه، نه localStorage** (فاز ۸/handoff). روی **۴۰۱** یک‌بار refresh + retryِ خودکار
   (کوکیِ HttpOnly با `credentials:include`)؛ refreshِ همزمان **یک‌بار** اجرا می‌شود (`refreshOnce`، برای `auth.refresh()` هم).
   ★★ **قطعی خروج نیست** (۱۴۰۵/۱۰/۰۷): `isServerAnswer` (`errors.ts`) جوابِ سرور را از قطعیِ شبکه، ۵xx، ۴۰۸ و ۴۲۹ جدا می‌کند. فقط اولی `onSessionEnded` را صدا می‌زند؛ در بقیه `auth.refresh()`
   و خودِ درخواست همان خطای قطعی را می‌دهند. ⚠️ پس `auth.refresh()` سه نتیجه دارد: `true`، `false` (نشست تمام است) و **خطا** (معلوم نیست).
   ⚠️⚠️ **استثنا — هر درخواستی که از مبدأِ ما بیرون می‌رود `credentials: "same-origin"` می‌گیرد** (`Opts.credentials`،
   M6 ردیفِ ۸٫۶). امروز فقط `assets.resolveBlob` است: ۳۰۲ به انبار. با `include`، مرورگر از انبار
   `Access-Control-Allow-Credentials: true` می‌خواهد؛ MinIO می‌دهد و آروان نه ⇒ روی هر محیطِ ما سبز بود و روی
   production `TypeError: Failed to fetch` (قابِ خالیِ تصویر). تستِ واحد فقط قرارداد را قفل می‌کند؛ رفتارِ مرورگر
   را `apps/web` با `test:e2e:assets` روی انبارِ سخت‌گیر اثبات می‌کند.
5. ★ **`process.env` نمی‌خواند** — `baseUrl`/`fetch` را param می‌گیرد (config کارِ apps/web است).

## ساختار

| فایل | چیست |
|---|---|
| `src/client.ts` | `createClient({ baseUrl, fetch? })` → متدهای گروه‌بندی‌شده (auth/me/teams/folders/boards/billing/links/assets/**admin** — M6: `admin.me`, `admin.stepUp.{request,verify}`, `admin.audit(query)` (keyset: `nextCursor` را برگردان، `null` = پایان)، فاز ۵: `admin.search(q)`, `admin.users.{get, boards, revealPhone, suspend, unsuspend}`, `admin.teams.get` (`suspend`/`unsuspend` بدونِ step-upِ تازه **۴۲۸ `STEP_UP_REQUIRED`** می‌دهند — مصرف‌کننده `stepUp.request/verify` را می‌زند و دوباره)؛ مسیرهای `internal`، فقط `sdk:contract` شکلشان را می‌سنجد). ★ `onSessionEnded(reason?)` — M6 ۵٫۲: `reason.code` کدِ خطای آخرین refreshِ ردشده (`USER_SUSPENDED` = حساب معلق، نه «دوباره وارد شو»)؛ افزودنی و اختیاری |
| `src/errors.ts` | `SdkError` (code/status/requestId/details — قالبِ §۵) · `isServerAnswer` |
| `contract/`(نیست) | تستِ قراردادی در `scripts/sdk-contract.ts` است (DB لازم دارد، بیرونِ verify) |

## دستورات

```bash
pnpm --filter @hamboom/sdk typecheck
pnpm --filter @hamboom/sdk test         # unit با fetchِ دروغین (داخلِ verify)
pnpm sdk:contract                        # ★ در برابرِ buildApp()ِ واقعی + DB (بیرونِ verify)
```

## ★ `sdk.admin.payments` (M6 فاز ۶)

`list`/`get` فقط staff؛ `verify`/`expire`/`refund`/`reconcile` **پشتِ step-up** (۴۲۸ `STEP_UP_REQUIRED` ⇒ اول
`admin.stepUp.request/verify`، بعد دوباره). ⚠️ `verify`/`expire` برای **هر** نتیجه ۲۰۰ می‌دهند — `outcome` را
بخوان، نه فقط کدِ HTTP. `refund` دو کانالِ صریح دارد؛ زرین‌پال امروز ۴۰۹ `REFUND_UNAVAILABLE` می‌دهد و ردِ
**قطعیِ** درگاه ۴۰۹ `REFUND_REJECTED` است (نه ۵۰۲ی «دوباره تلاش کن»).

## ★ `sdk.comments` (M7 فاز ۶، [ADR-078](../../ARCHITECTURE_DECISIONS.md#adr-078))

همه‌ی کارِ گفت‌وگو و منشن. متن همان‌طور که ذخیره شده می‌آید و منشن در آن `<@شناسه>` است؛ تبدیلش به نام کارِ رابط است
([`comment-text.ts`](../../apps/web/src/board/comment-text.ts)). `links.resolve` توکن را در **بدنه** می‌فرستد؛ آن را در نشانی نگذار.

## چیزهایی که اینجا انجام نمی‌شوند

منطقِ سرور (کارِ `apps/api`)؛ UI/state (کارِ `apps/web`)؛ ترابریِ WebSocket (کارِ `canvas-sync`؛ sdk فقط
`rt-token` را می‌گیرد، خودش وصل نمی‌شود)؛ و آپلودِ واقعیِ فایل به S3 (کلاینت با `fields`ِ presign مستقیم POST می‌کند).
