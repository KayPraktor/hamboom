# `infra/` — استقرارِ هم‌بوم

> **وضعیت: M5 تحویل شد (فاز ۰ تا ۱۰)** — ایمیج، CI، سخت‌سازیِ راز، رصدپذیری، انتخابِ
> رهبر، **دوامِ داده**، **نگهداشت**، **لبه‌ی TLS + سقفِ نرخ**، و نیمه‌ی کلاینتِ ADR-006.
> این فایل «چطور چیده شده و بالا می‌آید» را می‌گوید؛ **رویه‌ها** (استقرار، rollback، بازیابی،
> «چه کنم اگر…») در [`RUNBOOK.md`](RUNBOOK.md). ✅ همه‌ی آن‌ها در M7 فاز ۷ روی یک ماشینِ مجازیِ خالی اجرا شدند؛
> آنچه ماشینِ تمرین نمی‌تواند نشان دهد در RUNBOOK §۸ است.

| مسیر | چیست |
|---|---|
| ★★ [`RUNBOOK.md`](RUNBOOK.md) | **دفترچه‌ی اپراتور** — روزِ صفر، استقرارِ نو، rollback، بازیابی، «چه کنم اگر…»، cron |
| [`docker/docker-compose.yml`](docker/docker-compose.yml) | استکِ **توسعه** — فقط زیرساخت (postgres, redis, minio) |
| [`docker/docker-compose.prod.yml`](docker/docker-compose.prod.yml) | استکِ **production/staging** — زیرساخت + هر سه اپ |
| [`docker/api.Dockerfile`](docker/api.Dockerfile) · [`realtime`](docker/realtime.Dockerfile) · [`web`](docker/web.Dockerfile) | ایمیج‌ها |
| [`nginx/`](nginx/) | reverse proxy — ⚠️ `api-locations.conf` **تولیدشده** است |
| [`sql/`](sql/) | EXTENSIONهای اولیه + migrationهای مشترکِ realtime |
| ★ [`docs/observability.md`](../docs/observability.md) | `/metrics`، آستانه‌های هشدار، و `/healthz` در برابرِ `/readyz` |
| ★★ [`docs/backup-restore.md`](../docs/backup-restore.md) | پشتیبان، **مشقِ بازیابی**، و داستانِ migration در استقرار |

---

## چیدمان

```
              ┌──────────── web (nginx :443 TLS · :80 ریدایرکت/ACME) ────────────┐
  کاربر ──▶   │  /            → SPAِ ساخته‌شده (dist)                            │
              │  /static/…    → باندلِ hashدار (کشِ ابدی)                        │
              │  «پیشوندهای api» → api:3002      (+ سقفِ نرخِ لبه، ADR-064)     │
              │  /auth/otp    → همان، با سقفِ سخت‌تر (پیامک می‌فرستد)            │
              │  /rt          → realtime:3001 (WebSocket، سقفِ اتصال/IP)         │
              └──────────────────────────────────────────────────────────────────┘
                         │                    │
                   api (:3002)          realtime (:3001)
                         │                    │
                    postgres ◀───────────────┘   redis     Object Storage (آروان)
```

★ **فقط `web` پورت publish می‌کند** (۸۰ و ۴۴۳). postgres و redis و api و realtime هیچ
پورتی روی هاست ندارند — تنها از شبکه‌ی داخلیِ compose دیده می‌شوند. ★★ به همین دلیل api با
`TRUST_PROXY=true` بالا می‌آید: هر درخواستش از nginx می‌آید و IPِ واقعی در هدرِ
**بازنویسی‌شده‌ی** nginx است؛ بدونِ آن همه‌ی کاربران یک سطلِ نرخ داشتند (اندازه‌گیری‌شده،
[ADR-064](../ARCHITECTURE_DECISIONS.md#adr-064)).

★★ **یک مبدأ برای همه‌چیز.** دلیلش همان دلیلِ پروکسیِ devِ Vite است: کوکیِ refreshِ
HttpOnly مسیرِ `/auth` دارد و `baseUrl`ِ sdk خالی است. api روی دامنه‌ی جدا یعنی CORS و
کوکیِ third-party. (اثبات‌شده: چرخه‌ی کاملِ OTP → کوکی → `/me` → refresh از پشتِ همین
پروکسی کار کرد.)

---

## بالاآوردن روی یک ماشینِ تمیز

```bash
# ۱. فایلِ محیط را بساز
cp .env.production.example .env.production   # و همه‌ی «‼️»ها را عوض کن

# ۲. ایمیج‌ها — از ماشینِ توسعه فرستاده می‌شوند (ADR-063)، نه از رجیستری
#    روی ماشینِ توسعه:  pnpm infra:ship -- --build --tag=$(git rev-parse --short HEAD) --to=root@<IP>
#    و بعد IMAGE_TAG را در .env.production همان بگذار.
#    ⊕ یا اگر ترجیح می‌دهی همان‌جا build شود:
docker compose -f infra/docker/docker-compose.prod.yml --env-file .env.production build

# ۳. بالا آوردن — migration خودکار پیش از api اجرا می‌شود
docker compose -f infra/docker/docker-compose.prod.yml --env-file .env.production up -d

# ۴. وضعیت
docker compose -f infra/docker/docker-compose.prod.yml --env-file .env.production ps
```

### ⚠️ تفاوت‌های `.env.production` با `.env`ِ توسعه

| متغیر | توسعه | production |
|---|---|---|
| `DATABASE_URL` | `…@localhost:5544/…` | `…@postgres:5432/…` (نامِ سرویس در شبکه‌ی compose) |
| `REDIS_URL` | `…@localhost:7600/0` | `…@redis:6379/0` |
| `S3_ENDPOINT` | MinIOی لوکال | آروان (`https://s3.ir-thr-at1.arvanstorage.ir`) |
| `DATABASE_SSL` | `false` | `false` **فقط** تا وقتی دیتابیس در همان compose است — وگرنه ★ اپ بالا نمی‌آید |
| `APP_ENV` | `local` | `staging` یا `production` |
| `WEB_BASE_URL` · `ZARINPAL_CALLBACK_URL` | `localhost` | دامنه‌ی واقعی |

★★ **مسیرِ `ZARINPAL_CALLBACK_URL` باید دقیقاً `/billing/zarinpal/callback` باشد** —
`registerBillingRoutes` وگرنه در **بوت** می‌شکند (اثبات‌شده در همین ایمیج، exit 1).

✅ **`APP_ENV=production` بالا می‌آید** (M7 گام ۷٫۳، ماشینِ تمرین): با `SMS_PROVIDER=smsir` و `PAYMENT_PROVIDER=card_transfer` و مقصدِ معتبر،
و یک خریدِ کاملِ کارت‌به‌کارت رویش انجام شد. با درگاه یا پیامکِ ساختگی همچنان بالا **نمی‌آید** (`GatewayNotAllowedError` /
`SmsProviderNotAllowedError`). ⏳ روشن‌کردنش برای پولِ واقعی منتظرِ چکِ حقوقی/مالیاتی است ([ADR-070](../ARCHITECTURE_DECISIONS.md#adr-070)).
★ تا آن‌وقت **`APP_ENV=staging` کاملاً کار می‌کند**. گام‌های رفتن از یکی به دیگری: RUNBOOK §۱٫۶.

★★ **و سه گاردِ دیگر روی خودِ پیکربندی** ([`production-guards.ts`](../packages/config/src/production-guards.ts)):
رازِ ضعیف · دیتابیسِ **دورِ** بدونِ SSL · و متغیرهای dev-only (`RT_DEV_JWT_SECRET`،
`OTP_DEV_FIXED_CODE`). همه‌ی تخلف‌ها **با هم** گزارش می‌شوند، نه یکی‌یکی.

---

## کارهای اپراتور — همان ایمیجِ api، کانتینرِ یک‌بارمصرف

★★ [ADR-062](../ARCHITECTURE_DECISIONS.md#adr-062): کارِ دوره‌ای **`apps/worker` نمی‌خواهد**.
هیچ ایمیجِ دومی هم لازم نیست — همان ایمیجِ api با `command`ِ دیگر اجرا می‌شود.

```bash
C="docker compose -f infra/docker/docker-compose.prod.yml --env-file .env.production"

# migration دستی (در `up` خودکار است)
$C run --rm migrate

# قالب‌های آماده (M7 فاز ۴، در `up` خودکار است؛ دوباره‌اجرا بی‌اثر) — فقط اگر انبار هنگامِ استقرار جواب نداده بود
$C run --rm templates

# نسخه‌ی خودکارِ بوردها — از cronِ خودِ VM، هر شب پیش از پشتیبان (M7 فاز ۵)
$C --profile ops run --rm auto-version
$C --profile ops run --rm auto-version node scripts/purge-versions.ts   # نسخه‌های منقضی، فقط گزارش

# آشتی‌دهیِ پرداخت — از cronِ خودِ VM
$C --profile ops run --rm reconcile
$C --profile ops run --rm reconcile node scripts/billing-reconcile.ts --dry-run

# ★★ دوامِ داده (M5 فاز ۷ + M6 فاز ۲) — پشتیبانِ جفت شبانه، دو مشق **هفتگی**
$C --profile ops run --rm backup-all node scripts/backup-all.ts --prune=14   # dump + آینه، یک stamp
$C --profile ops run --rm restore-drill                                      # ۶ چک روی دیتابیسِ drill
$C --profile ops run --rm restore-storage                                    # ۶ چک روی باکتِ drill؛ --to-live = بازیابیِ واقعی

# ★ staff (M6 فاز ۳، ADR-066) — تنها راهِ اعطا/سلب؛ پرچم + ردیفِ audit در یک تراکنش
$C --profile ops run --rm grant-staff node scripts/admin-grant-staff.ts --phone=09XXXXXXXXX
$C --profile ops run --rm grant-staff node scripts/admin-grant-staff.ts --phone=09XXXXXXXXX --revoke
# ⛔ تعلیقِ حساب اسکریپت ندارد و عمداً از پنل است (M6 فاز ۵، RUNBOOK §۷٫۲): step-up + یک تراکنش + audit با دلیل؛
#    سنجه‌اش از ماشینِ توسعه: pnpm admin:access (staff ⇒ viewer، تعلیق fail-closed در نقاطِ ورود)
# ⛔ و از M6 فاز ۶، **استرداد/ابطال/verifyِ دستیِ پرداخت هم اسکریپت ندارند** و از پنل‌اند (RUNBOOK §۵ و §۷٫۳):
#    هر پنج عمل (با تاییدِ کارت‌به‌کارت — RUNBOOK §۷٫۳الف) step-up و ردیفِ ممیزی دارند، ابطال پیش از باطل‌کردن یک verifyِ تازه می‌زند، و استردادِ زرین‌پال
#    امروز REFUND_UNAVAILABLE است (ADR-068) ⇒ «ثبتِ استردادِ دستی» با شماره‌ی مرجعِ پنلِ درگاه.
#    ⚠️ `UPDATE payments` دستی جواب نمی‌دهد: CHECKهای migrationِ 0009 ردش می‌کنند و ردیفِ audit نمی‌مانَد.
#    سنجه‌اش از ماشینِ توسعه: pnpm billing:refund (۱۰ چک، در CI)

# ★ نگهداشتِ ممیزی (M6 فاز ۴، ADR-067 §۴) — AUDIT_RETENTION_DAYS=۳۶۵ بدونِ پیش‌فرض؛ پیش‌فرض فقط گزارش
$C --profile ops run --rm purge-audit
$C --profile ops run --rm purge-audit node scripts/purge-audit.ts --delete

# نگهداشت و پاک‌سازی (فاز ۸) — ⚠️ ترتیب اجباری است
$C --profile ops run --rm purge node scripts/purge-deleted.ts --delete   # مرز: TRASH_RETENTION_DAYS=۳۰
$C --profile ops run --rm sweep-orphans node scripts/sweep-orphans.ts --delete
```

⚠️⚠️ **اول purge بعد sweep.** purge فقط **ردیف** می‌بَرد؛ بلابِ S3 با CASCADE پاک
نمی‌شود (نشتیِ ثبت‌شده از M3) و تازه بعدش **یتیم** می‌شود تا جاروب برش دارد. برعکسش
بی‌اثر است: تا ردیف هست، جاروب بلاب را «دارای مرجع» می‌بیند — که همان رفتارِ درست است.

⚠️ **هر دو پیش‌فرضِ «فقط گزارش» دارند** و `--delete` صریح می‌خواهند. مرزِ `purge` از
`TRASH_RETENTION_DAYS` می‌آید — **۳۰ روز**، تصمیمِ مالک (M5-D9، ۱۴۰۵/۰۶/۱۹)؛ تا پیش از آن
اسکریپت عمداً هیچ پیش‌فرضی نداشت. `--days=N` فقط overrideِ یک اجراست.

★★ **مشقِ بازیابی تزئینی نیست:** یک پشتیبانِ بازیابی‌نشده پشتیبان نیست. روی یک دیتابیسِ
موقت برمی‌گرداند و پنج ادعا را می‌سنجد — از جمله **شمارشِ ردیف**، که تنها چکی است که
پشتیبانِ «schema سالم، داده غایب» را می‌گیرد. جزئیات در
[`docs/backup-restore.md`](../docs/backup-restore.md).

⚠️ **فقط این ورودی‌ها از `scripts/` در ایمیج پشتیبانی می‌شوند** — `migrate.ts`،
`billing-reconcile.ts`، `backup-db.ts`، `backup-storage.ts`، `backup-all.ts`، `restore-drill.ts`،
`restore-storage.ts`، `sweep-orphans.ts`، `purge-deleted.ts`، `admin-grant-staff.ts`، `purge-audit.ts`، `templates-publish.ts`، `boards-auto-version.ts` و `purge-versions.ts` (به‌همراهِ کمکی‌هایشان). بقیه ابزارِ dev/CI اند و وابستگی‌هایشان در نصبِ `--prod` نیستند.
★ فهرست در `PRODUCTION_SCRIPTS`ِ [`check-workspace-deps.ts`](../scripts/check-workspace-deps.ts)
است و گیتِ `deps` جداافتادنش از Dockerfile را قرمز می‌کند.

---

## رساندنِ ایمیج به VM — [ADR-063](../ARCHITECTURE_DECISIONS.md#adr-063)

★ **بدونِ رجیستری.** CI ایمیج‌ها را **می‌سازد و گیت می‌شود، ولی push نمی‌کند**؛ انتقال یک
آرشیوِ `docker save` است که روی ssh بارگذاری می‌شود:

```bash
pnpm infra:ship                                   # تمرینِ محلی (بدونِ ssh)
pnpm infra:ship -- --build --tag=$(git rev-parse --short HEAD) --to=root@<IP>
pnpm infra:ship -- --self-test                    # دو شکستنِ عمدی
pnpm infra:ship -- --to=root@<IP> --base          # + postgres/redis، اگر VM به Docker Hub نمی‌رسد
```

**اندازه‌گیریِ واقعی:** هر سه ایمیج با `docker save` **۱۸۵MB** می‌شوند و api تنها
**۱۱۹MB** — نه ۱٫۲GBی که `docker images` نشان می‌دهد (آن عدد لایه‌های مشترک را چند بار
می‌شمارد). با این اعداد رجیستری فقط چند دقیقه صرفه‌جویی می‌کند و در عوض **دو** وابستگیِ
شبکه‌ای می‌آورد که هیچ‌کدام در کنترلِ ما نیستند.

★ **انتقال در مقصد راستی‌آزمایی می‌شود:** بعد از `docker load`، هر تگ `inspect` می‌شود و
شناسه‌اش با مبدأ سنجیده می‌شود — وگرنه یک بارگذاریِ ناقص یا یک ایمیجِ هم‌نامِ **قدیمی** در
مقصد، «موفق» دیده می‌شود.

⚠️ اسکریپت `IMAGE_TAG` را چاپ می‌کند؛ همان را در `.env.production` بگذار. حدس‌زدنش ممنوع.

---

## TLS — [ADR-064](../ARCHITECTURE_DECISIONS.md#adr-064): دو فایل، هر منبعی

★★ nginx فقط **دو فایل** می‌خواهد: `fullchain.pem` و `privkey.pem` در `TLS_DIR` (پیش‌فرض
`infra/docker/tls/`، gitignore). حالت را کانتینر در بوت خودش انتخاب می‌کند:

| گواهی | `APP_ENV` | نتیجه |
|---|---|---|
| هست | هرچه | **۴۴۳ https** + ۸۰ ریدایرکت/ACME/سلامت + HSTS یک‌ساله |
| نیست | `staging` | ۸۰ http با هشدارِ بلند در لاگ — فقط برای staging/لوکال |
| نیست | `production` | **کانتینر بالا نمی‌آید** (exit 1) — همان الگوی گاردهای بوتِ api |

«**آروان یا certbot**» تصمیمِ روزِ استقرار است؛ اولین استقرار (۱۴۰۵/۰۷/۰۳) با certbot رفت. هر دو
همین دو فایل را می‌سازند:

```bash
# الف) گواهی از پنلِ آروان: دو فایل را دانلود کن و همین‌جا بگذار
cp ~/Downloads/fullchain.pem ~/Downloads/privkey.pem infra/docker/tls/

# ب) certbot روی خودِ VM (HTTP-01 از webrootِ همین nginx، روی ۸۰)
#    ★ روزِ صفر: هنوز گواهی نیست ⇒ web با APP_ENV=staging بالا بیاور (حالتِ http؛ production
#      بدونِ گواهی اصلاً بالا نمی‌آید) — مسیرِ /.well-known/acme-challenge/ در هر دو حالت هست.
apt install certbot
certbot certonly --webroot -w "$(pwd)/infra/docker/acme" -d hamboom.ir -d www.hamboom.ir
#   ⚠️ live/ را مستقیم mount نکن — symlink است و داخلِ کانتینر می‌شکند. کپی کن:
install -m 600 /etc/letsencrypt/live/hamboom.ir/{fullchain,privkey}.pem infra/docker/tls/
#   و همین دو خط را در هوکِ تمدید بگذار (/etc/letsencrypt/renewal-hooks/deploy/hamboom.sh)
#   با یک reload در انتها:
$C exec web nginx -s reload
```

★ **بدونِ VM هم اثبات شد:** با یک گواهیِ خودامضا هر سه حالت روی همین ماشین اجرا شد
(http→۳۰۱ · https ۲۰۰ با HSTS و هدرهای امنیتی · TLS ۱٫۰/۱٫۱ رد · wss از پشتِ TLS ⇒ ۱۰۰۸ ·
production بدونِ گواهی exit 1) و همان سه حالت **در CI** روی ایمیجِ ساخته‌شده تکرار می‌شود
(`images.yml`).

⚠️ **سقفِ نرخِ لبه و CGNAT.** کلید IP است و در ایران یک IP می‌تواند یک اداره یا صدها مشترکِ
موبایل باشد؛ عددها عمداً سخاوتمندند و دلیلشان در [`zones.conf`](nginx/zones.conf) است.
سقفِ سخت‌تر فقط روی `/auth/otp` است (پیامک می‌فرستد)، نه روی `/auth` (که `refresh`ش را هر
بارگذاریِ SPA می‌زند). ✅ دو سقفِ **خودِ api** هم به‌ازای IP‌اند و مالک عددشان را بعد از
بارِ M7 ۷٫۵ تعیین کرد: `RATE_LIMIT_MAX=1500` در دقیقه (اداره‌ی ۵۰ نفره) و `RATE_LIMIT_OTP_MAX=10` پیامک در دقیقه. با ۱۰۰ و ۵ِ قبلی دو سه نفر
پشتِ یک IP سقف را پر می‌کردند. سنجه‌شان ۴۲۹های api در لاگ است.

---

## ⚠️ پروکسی: تنها جایی که نباید دستی ویرایش شود

`nginx/api-locations.conf` از [`apps/web/src/api-prefixes.ts`](../apps/web/src/api-prefixes.ts)
**تولید** می‌شود — همان فهرستی که پروکسیِ devِ Vite هم از آن می‌آید.

```bash
pnpm infra:check-proxy              # گیت (داخلِ pnpm verify هم هست)
pnpm infra:check-proxy -- --write   # بازتولید بعد از افزودنِ مسیرِ نو به api
```

گیت سه چیز را با هم می‌سنجد: مسیرهای **واقعیِ ثبت‌شده‌ی** api، فهرستِ پروکسیِ dev، و
فایلِ nginx. اگر مسیری از قلم بیفتد، کاربر به‌جای JSON صفحه‌ی SPA می‌گیرد — همان کلاسِ
نقصی که در فاز ۹ی M4 فقط با اجرای واقعی پیدا شد.

---

## ⚠️⚠️ پیش از افزودنِ نودِ دوم این را بخوان

★ **ممیزیِ M5 گام ۶٫۳.** امروز استقرار **تک‌نودی** است و همه‌چیز درست کار می‌کند. سه چیز
وضعیتِ درون‌حافظه‌ای دارند؛ برای هرکدام سوال این بود: **باگِ درستی است یا فقط اتلاف؟**

| چه چیزی | با نودِ دوم چه می‌شود | حکم |
|---|---|---|
| ✅ **آشتی‌دهیِ بازه‌ای** | هر نود تایمرِ خودش را دارد | **حل شد** — advisory lock ([ADR-060](../ARCHITECTURE_DECISIONS.md#adr-060))؛ فقط یک نود sweep می‌کند |
| ✅ **`Idempotency-Key`ِ پرداخت** | میان‌افزارِ حافظه‌ای نود B کلیدِ نود A را نمی‌شناسد | ★★ **درستی از قبل امن بود** — یکتاییِ `payments_idem_uq` در **دیتابیس**، نه میان‌افزار. و شکافِ باقی‌مانده (۵۰۰ی بازنده‌ی هم‌زمان) در فاز ۶ بسته شد |
| ⚠️ **`Idempotency-Key`ِ بقیه‌ی POSTها** | دو کلیکِ هم‌زمان روی دو نود ⇒ **دو بورد/تیم/فولدر** | **باگِ کاربری، نه فساد داده.** پول درگیر نیست. رفع = ذخیره‌ی مشترک (Redis) |
| ⚠️ **سقفِ نرخ** (`@fastify/rate-limit`، حافظه‌ای) | هر نود جدا می‌شمارد ⇒ سقفِ موثر **N برابر** | **تضعیفِ حفاظت.** `RATE_LIMIT_OTP_MAX=10` با ۳ نود یعنی ۳۰ پیامک — هم هزینه، هم سطحِ enumeration |

⇒ **شرطِ نودِ دوم:** هر دو موردِ ⚠️ باید به یک ذخیره‌ی مشترک بروند. تا آن‌وقت `web` تنها
درِ ورودی است و **یک** نودِ api/realtime پشتش می‌ایستد.

★★ **و چرا نودِ دوم امروز اصلاً لازم نیست:** تریگرش عددی است و حالا اندازه‌پذیر —
`hamboom_rt_adr048_trigger_ratio` در [`observability.md`](../docs/observability.md).

---

## آنچه هنوز نیست

| چه چیزی | کجا |
|---|---|
| منبعِ گواهی | پنلِ آروان یا certbot (RUNBOOK §۱٫۲ث)؛ nginx فقط دو فایل می‌خواهد و به منبعش بی‌اعتناست (ADR-064) |
| CDN جلوی WebSocket | باید از VM اندازه گرفته شود؛ پیشنهاد: WS مستقیم روی VM، CDN فقط جلوی فایلِ ایستا |
| CSP | بومِ Excalidraw استایلِ inline/workerِ blob: دارد — فقط با E2E در مرورگر تنظیم می‌شود |
| بازیابیِ Object Storage | ✅ M6 فاز ۲: `restore-storage` (۶ چک، خودآزمون با ۶ شکستنِ عمدی) — [`RUNBOOK §۴٫۱`](RUNBOOK.md)؛ ✅ `--to-live` دو بار در تمرینِ حادثه‌ی ترکیبی اجرا شد (۱۴۰۵/۰۷/۱۷ و، روی ماشینِ تمرین، ۱۴۰۵/۱۰/۰۴) |

