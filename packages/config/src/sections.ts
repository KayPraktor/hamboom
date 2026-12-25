import { z } from "zod";

/**
 * بخش‌های schema متغیرهای محیطی — PLAN.md بخش ۴.
 *
 * عمداً **ترکیب‌پذیر** است، نه یک schema بزرگِ واحد: هر اپ فقط بخش‌هایی را که
 * مصرف می‌کند لازم دارد. اگر یک schema واحد بود، `apps/realtime` برای بالا آمدن
 * مجبور بود `ZARINPAL_MERCHANT_ID` هم داشته باشد — و آن‌وقت اولین کاری که کسی
 * می‌کند این است که یک مقدارِ الکی بگذارد تا رد شود، و از آن به بعد گیت مرده است.
 *
 * M3/M4 بخش‌های خودشان (S3، احراز هویت، پیامک، زرین‌پال) را از PLAN بخش ۴
 * همین‌جا اضافه می‌کنند.
 */

/**
 * بولینِ محیطی.
 *
 * `Boolean("false") === true` است، پس `z.coerce.boolean()` برای متغیرِ محیطی
 * **غلط** است و بی‌صدا هر مقداری را `true` می‌کند. اینجا فقط دو رشته‌ی صریح.
 */
function envBoolean(defaultValue: "true" | "false") {
  return z
    .enum(["true", "false"])
    .default(defaultValue)
    .transform((value) => value === "true");
}

/**
 * عددِ صحیحِ **صفرپذیر** از رشته‌ی محیطی.
 *
 * ⚠️ `envInt` عمداً `positive()` است و مقدارِ `0` را **رد** می‌کند. ولی `VAT_PERCENT=0`
 * پیش‌فرضِ توسعه است ([ADR-052](../../../ARCHITECTURE_DECISIONS.md#adr-052)/M4-D6) و باید
 * بالا بیاید — پس هر آستانه‌ای که صفرش معنادار است باید از این بیاید، نه از `envInt`.
 */
function envIntFromZero(defaultValue: number) {
  return z.coerce.number().int().min(0).default(defaultValue);
}

/** عددِ صحیحِ مثبت از رشته‌ی محیطی. */
/**
 * ★★ یک **مبدأ** (scheme + host + port)، نه هر URLی — M6 ردیفِ ۸٫۷.
 *
 * `z.url()` به‌تنهایی کافی نیست و این را اولین استقرارِ واقعی نشان داد:
 * اسکیمِ **دوتایی** («https» دو بار، با `://` وسطش) یک URLِ **کاملاً معتبر** است — فقط
 * میزبانش «https» و بقیه‌اش مسیر می‌شود. هیچ‌چیز نشکست؛ فقط هر ریدایرکتی بی‌صدا به جای
 * اشتباه رفت. همسایه‌اش `ZARINPAL_CALLBACK_URL` گاردی داشت که بلند می‌شکست، این یکی نه.
 *
 * ⊕ نمونه‌ی واقعی عمداً این‌جا نوشته نمی‌شود: گیتِ P2 هر میزبانی را در فایلِ runtime
 *   می‌گیرد و نمی‌تواند کامنت را از کد تشخیص دهد — و **همین درست است**.
 *
 * سه قاعده، هر سه از همان خرابی:
 * ۱. پروتکل فقط `http`/`https`.
 * ۲. میزبان نباید خودش یک نامِ scheme باشد (**امضای دقیقِ اسکیمِ دوتایی**).
 * ۳. مسیر باید خالی باشد — مبدأ مسیر ندارد، و مسیرِ ناخالی یعنی چیزی اشتباه چسبیده.
 */
function envOrigin(defaultValue: string) {
  return z
    .url()
    .default(defaultValue)
    .refine(
      (value) => {
        let url: URL;
        try {
          url = new URL(value);
        } catch {
          return false;
        }
        if (url.protocol !== "http:" && url.protocol !== "https:") return false;
        if (url.hostname === "http" || url.hostname === "https") return false;
        if (url.hostname.length === 0) return false;
        return url.pathname === "/" || url.pathname === "";
      },
      {
        message:
          "باید یک **مبدأ** باشد: اسکیم + میزبان (+ پورت)، بدونِ مسیر. " +
          "⚠️ اسکیمِ دوتایی یک URLِ معتبر است ولی میزبانش «https» می‌شود و هر ریدایرکتی بی‌صدا غلط می‌رود.",
      },
    );
}

function envInt(defaultValue: number) {
  return z.coerce.number().int().positive().default(defaultValue);
}

/** ── عمومی ─────────────────────────────────────────────────────────── */
export const appEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  /**
   * ★ محیطِ منطقیِ اپ — با `NODE_ENV` یکی نیست.
   *
   * گیتِ [ADR-031](../../../ARCHITECTURE_DECISIONS.md#adr-031) روی **همین** می‌نشیند:
   * با `production`، پیاده‌سازی‌های dev (مثلِ `DevBoardAuthority`) نباید بالا بیایند.
   */
  APP_ENV: z.enum(["local", "staging", "production"]).default("local"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
});
export type AppEnv = z.infer<typeof appEnvSchema>;

/** ── PostgreSQL ────────────────────────────────────────────────────── */
export const databaseEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, "باید یک رشته‌ی اتصالِ معتبرِ postgres باشد"),
  DATABASE_SSL: envBoolean("false"),
  DATABASE_POOL_MAX: envInt(20),
});
export type DatabaseEnv = z.infer<typeof databaseEnvSchema>;

/** ── Redis ─────────────────────────────────────────────────────────── */
export const redisEnvSchema = z.object({
  REDIS_URL: z.string().min(1, "باید یک رشته‌ی اتصالِ معتبرِ redis باشد"),
  REDIS_TLS: envBoolean("false"),
});
export type RedisEnv = z.infer<typeof redisEnvSchema>;

/** ── Realtime (M2) ─────────────────────────────────────────────────── */
export const realtimeEnvSchema = z.object({
  RT_PORT: envInt(3001),
  RT_MAX_ROOMS_PER_NODE: envInt(500),
  RT_ROOM_IDLE_TIMEOUT_MS: envInt(120_000),
  /** باید **کوتاه‌تر** از idle timeoutِ لودبالانسر باشد — ADR-006. */
  RT_HEARTBEAT_INTERVAL_MS: envInt(25_000),
  RT_SNAPSHOT_EVERY_UPDATES: envInt(500),
  RT_SNAPSHOT_EVERY_MS: envInt(60_000),
  /**
   * ریشه‌ی `FsSnapshotStore` (D-3) — جای Object Storage تا M3.
   *
   * ★ مسیرِ **لوکال** عمدی است (P3): توسعه نباید به حسابِ ابریِ واقعی نیاز
   * داشته باشد. با آمدنِ `packages/storage`، این متغیر جایش را به تنظیماتِ
   * S3 می‌دهد و خودش می‌رود.
   */
  RT_SNAPSHOT_DIR: z.string().min(1).default(".hamboom/snapshots"),
  /** سقفِ سختِ حجمِ هر بورد — ریسکِ ثبت‌شده در PLAN بخش ۱۰. */
  RT_MAX_DOC_BYTES: envInt(52_428_800),
});
export type RealtimeEnv = z.infer<typeof realtimeEnvSchema>;

/**
 * ── ⚠️ `devAuthEnvSchema` حذف شد (M5 گام ۴٫۴) ───────────────────────────
 *
 * `RT_DEV_JWT_SECRET` برای `DevBoardAuthority` بود، و آن پیاده‌سازی در **M3 فاز ۷**
 * حذف شد — از آن روز این بخش **هیچ مصرف‌کننده‌ای نداشت**. قاعده‌ی سرِ همین فایل همان
 * موقع هم می‌گفت فقط بخشِ دارای مصرف‌کننده بماند؛ این یکی از قلم افتاده بود.
 *
 * ★ ولی **وجودِ** آن متغیر هنوز معنا دارد: نشانه‌ی یک `.env`ِ کپی‌شده از dev. پس
 * به‌جای schema، حالا [`assertProductionConfig`](./production-guards.ts) در
 * `APP_ENV=production` وجودش را **رد** می‌کند.
 */

/**
 * ── Object Storage سازگار با S3 (M3، `packages/storage`) ─────────────────
 *
 * سوییچِ MinIO↔آروان **فقط** با همین env (P4، PLAN §۴): endpoint و کلیدها عوض
 * می‌شوند، ولی `S3_REGION` و `S3_FORCE_PATH_STYLE` روی آروان هم همان می‌مانند.
 *
 * ⚠️ **`S3_FORCE_PATH_STYLE` متغیرِ مستقل است، نه ثابت** ([ADR-013](../../../ARCHITECTURE_DECISIONS.md#adr-013)،
 * probe ۳٫۰): رفتارِ presign بین سرویس‌های S3 فرق می‌کند و MinIO این را لازم دارد.
 *
 * فقط بخشِ **دارای مصرف‌کننده در M3** است (خط‌قرمزِ این پکیج): connection + TTL +
 * دو باکتِ `snapshots` (گام ۳٫۲) و `assets` (گام ۳٫۳). `S3_BUCKET_EXPORTS` و
 * `S3_PUBLIC_BASE_URL` عمداً نیامده‌اند تا مصرف‌کننده‌شان (worker/CDN، بعد از M3) بیاید.
 */
export const s3EnvSchema = z.object({
  S3_ENDPOINT: z.string().min(1, "endpointِ S3 لازم است (لوکال: http://localhost:9000)"),
  S3_REGION: z.string().min(1).default("ir-thr-at1"),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: envBoolean("true"),
  /** TTLِ پیش‌فرضِ URLهای امضاشده (presignGet/presignUpload) — ثانیه. */
  S3_PRESIGN_TTL_SECONDS: envInt(900),
  S3_BUCKET_ASSETS: z.string().min(1).default("hamboom-assets"),
  S3_BUCKET_SNAPSHOTS: z.string().min(1).default("hamboom-snapshots"),
});
export type S3Env = z.infer<typeof s3EnvSchema>;

/**
 * ── ★★ باکتِ پشتیبان (M5 فاز ۷، تصمیمِ M5-D7) ────────────────────────────
 *
 * ⚠️ **عمداً بخشِ جداست، نه فیلدی داخلِ `s3EnvSchema`.** دو دلیل، و هر دو عملی‌اند:
 *
 * ۱. **کمترین دسترسیِ لازم** — `apps/api` و `apps/realtime` هرگز به باکتِ پشتیبان
 *    کاری ندارند. اگر این فیلد داخلِ `s3EnvSchema` بود، هر دو سرور مجبور بودند اسمش
 *    را بدانند و مقدارش را داشته باشند؛ همان کاری که فاز ۴ برای configِ آشتی‌دهی
 *    **برعکسش** را کرد.
 * ۲. **یک دامنه‌ی خرابی برای داده و پشتیبانش یعنی هیچ پشتیبانی** (M5-D7). جدابودنِ
 *    باکت باید در خودِ تایپ دیده شود، نه فقط در یک عدد پیکربندی.
 *
 * مصرف‌کننده‌ی **نوشتن**: فقط `scripts/backup-db.ts`، `scripts/backup-storage.ts` و
 * `scripts/restore-drill.ts`.
 *
 * ⚠️ **از M6 فاز ۷٫۴ این ادعا فقط برای نوشتن درست است:** `GET /admin/system` باکتِ پشتیبان را
 * **می‌خوانَد** (سنِ آخرین dump/mirror) و نامش را از `adminProbeEnvSchema` می‌گیرد، نه این‌جا.
 * ⊕ و یک صداقتِ لازم: api از قبل همان کلیدهای S3 را داشت، پس تا آن روز فقط **نام** را نداشت،
 * نه دسترسی را — «کمترین دسترسی» این‌جا یعنی کمترین **دانستن**، نه یک مرزِ رمزنگارانه.
 */
export const backupEnvSchema = z.object({
  S3_BUCKET_BACKUPS: z.string().min(1).default("hamboom-backups"),
});
export type BackupEnv = z.infer<typeof backupEnvSchema>;

/**
 * ── ★★ probeِ وضعیتِ سیستمِ پنل (M6 فاز ۷٫۴، ADR-067) ────────────────────
 *
 * ⚠️⚠️ **هر دو متغیرِ اتصال عمداً اختیاری‌اند — و این برعکسِ `AUDIT_RETENTION_DAYS` است.**
 * آن یکی یک سیاستِ **مخرب** بود (داده چند روز بعد پاک شود) و حدس‌زدنش خطرناک، پس بدونِ عدد
 * بالا نمی‌آید. این‌ها ورودیِ یک **چکِ سلامت**‌اند: `REDIS_URL` در `redisEnvSchema` پیش‌فرض
 * ندارد، پس افزودنِ مستقیمِ آن بخش به `apiEnvSchema` یعنی api **همه‌جا** بدونِ آن بوت نمی‌شود —
 * `.env.example`ی که CI از رویش می‌سازد، انکرِ `x-api-env`ِ compose، و هر محیطِ قدیمی. برای یک
 * چکِ سلامت، «پیکربندی نشده» جوابِ درست است، نه مرگِ سرور.
 *
 * ⚠️ **`S3_BUCKET_BACKUPS` این‌جا عمداً پیش‌فرضِ `backupEnvSchema` را به ارث نمی‌برد.** یک نامِ
 * حدسی روی محیطی که باکتش نامِ دیگری دارد، چکِ سلامت را **قرمزِ دروغین** می‌کند؛ و یک هشدارِ
 * دروغین بدتر از نبودِ هشدار است، چون اپراتور یاد می‌گیرد نادیده‌اش بگیرد.
 *
 * ⚠️ **تله‌ی ترکیب:** `REDIS_URL` این‌جا اختیاری و در `redisEnvSchema` اجباری است. این دو بخش
 * هرگز نباید با `.and()` به هم برسند (api فقط این یکی را دارد، realtime فقط آن یکی) — وگرنه
 * اشتراکِ تایپ سخت‌گیرانه‌تر می‌شود و api دوباره بدونِ Redis بوت نمی‌شود.
 */
export const adminProbeEnvSchema = z.object({
  /** نبودنش ⇒ چکِ Redis «نمی‌دانم» می‌شود، نه «خراب». */
  REDIS_URL: z.string().min(1).optional(),
  REDIS_TLS: envBoolean("false"),
  /** نبودنش ⇒ چکِ باکتِ پشتیبان و سنِ پشتیبان «نمی‌دانم» می‌شوند. */
  S3_BUCKET_BACKUPS: z.string().min(1).optional(),
  /**
   * مهلتِ **هر** probe. اندازه‌گیریِ ۷٫۰: PINGِ زنده ۱۵٫۸ms، پورتِ بسته ۲٫۶ms، و میزبانِ
   * بی‌پاسخ **تا خودِ مهلت** طول می‌کشد — پس این عدد است که زمانِ بدترین حالت را می‌بندد،
   * نه کدِ خطا. probeها موازی‌اند، پس سقفِ کلِ درخواست هم تقریباً همین است.
   */
  ADMIN_SYSTEM_TIMEOUT_MS: envInt(2_000),
  /** آستانه‌ی «پشتیبانِ کهنه» — عددِ سیاستیِ تاییدشده‌ی فاز ۰: ۳۰ ساعت. */
  ADMIN_BACKUP_STALE_HOURS: envInt(30),
});
export type AdminProbeEnv = z.infer<typeof adminProbeEnvSchema>;


/**
 * ── ★ نگهداشتِ داده (M5 گام ۸٫۱، تصمیمِ M5-D9) ───────────────────────────
 *
 * «چند روز بعد از انداختن در سطل، بورد واقعاً پاک شود؟» — **۳۰ روز**، تصمیمِ مالک
 * (۱۴۰۵/۰۶/۱۹). این عدد **سیاست** است نه پارامترِ فنی: به انتظارِ کاربر و تعهدِ ما
 * بسته است. به همین دلیل تا پیش از این تاریخ `purge-deleted.ts` اصلاً پیش‌فرض نداشت
 * و بدونِ `--days` بالا نمی‌آمد؛ حالا پیش‌فرض همان تصمیم است، نه حدسِ ما.
 *
 * ⚠️ عوض‌کردنِ این عدد یعنی عوض‌کردنِ تعهد به کاربر — تصمیمِ مالک است، نه تنظیمِ اپراتور.
 * مصرف‌کننده: فقط `scripts/purge-deleted.ts`.
 */
export const retentionEnvSchema = z.object({
  /** روزهای ماندن در سطلِ بازیافت پیش از حذفِ نهایی (M5-D9: ۳۰). */
  TRASH_RETENTION_DAYS: envInt(30),
});
export type RetentionEnv = z.infer<typeof retentionEnvSchema>;

/**
 * ── ★ نگهداشتِ ممیزی (M6 فاز ۴٫۴، [ADR-067](../../../ARCHITECTURE_DECISIONS.md#adr-067) §۴) ────
 *
 * «ردیفِ audit چند روز بماند؟» سیاست است (تصمیمِ مالک ۱۴۰۵/۰۶/۲۱: **۳۶۵**) و عمداً **بدونِ
 * پیش‌فرض** در schema: `purge-audit` بدونِ آن اصلاً بالا نمی‌آید، تا یک `.env`ِ ناقص بی‌صدا
 * پرونده‌ی استرداد/تعلیقِ پارسال را پاک نکند. بخشِ جداست (نه فیلدی در `retentionEnvSchema`)
 * چون `purge-deleted` و envِ backup به این نیازی ندارند و نباید با نبودش بشکنند.
 * مصرف‌کننده: فقط `scripts/purge-audit.ts`.
 */
export const auditRetentionEnvSchema = z.object({
  AUDIT_RETENTION_DAYS: z.coerce
    .number({ error: "AUDIT_RETENTION_DAYS لازم است — عددِ سیاستیِ مالک (۳۶۵)، بدونِ پیش‌فرض" })
    .int()
    .positive(),
});
export type AuditRetentionEnv = z.infer<typeof auditRetentionEnvSchema>;

/**
 * ── احراز هویتِ M3 (`apps/api` فاز ۵) ───────────────────────────────────
 *
 * ★ رازِ HS256 (PLAN §۴): auth-core آن را **param** می‌گیرد، از `process.env` نمی‌خواند. حداقلِ ۳۲
 * کاراکتر تا کسی با کلیدِ کوتاه توکن جعل نکند. TTLها ثانیه‌اند و از **یک** signer می‌آیند (قفلِ exp).
 */
export const authEnvSchema = z.object({
  JWT_SECRET: z.string().min(32, "حداقل ۳۲ کاراکتر لازم است (رازِ HS256)"),
  /** عمرِ access token (JWT) — پیش‌فرض ۱۵ دقیقه. */
  ACCESS_TOKEN_TTL_SECONDS: envInt(900),
  /** عمرِ refresh token — پیش‌فرض ۳۰ روز. */
  REFRESH_TOKEN_TTL_SECONDS: envInt(2_592_000),
  /** عمرِ rt-tokenِ WS — پیش‌فرض ۶۰ ثانیه (سقفِ آینده ۲× همین است). */
  RT_TOKEN_TTL_SECONDS: envInt(60),
});
export type AuthEnv = z.infer<typeof authEnvSchema>;

/**
 * ── OTP (`apps/api` فاز ۵) ──────────────────────────────────────────────
 *
 * ★ کد hash می‌شود و هرگز لاگ نمی‌شود (P7)؛ اینجا فقط سیاستِ زمان/تلاش/cooldown. `OTP_DEV_FIXED_CODE`
 * فقط برای dev است — اگر ندهی، کد **تصادفی** است و از لاگِ MockSms خوانده می‌شود.
 */
export const otpEnvSchema = z.object({
  OTP_TTL_SECONDS: envInt(120),
  OTP_MAX_ATTEMPTS: envInt(5),
  OTP_COOLDOWN_SECONDS: envInt(60),
  /** کدِ ثابتِ dev (اختیاری) — فقط وقتی `APP_ENV=local`. وگرنه تصادفی. */
  OTP_DEV_FIXED_CODE: z
    .string()
    .regex(/^\d{6}$/, "باید ۶ رقم باشد")
    .optional(),
});
export type OtpEnv = z.infer<typeof otpEnvSchema>;

/**
 * ── پورتِ سرورِ `apps/api` ───────────────────────────────────────────────
 *
 * ★ نامش عمداً `PORT` است (نه `API_PORT`): ابزارهای میزبانی/preview پورتِ آزاد را با متغیرِ
 * استانداردِ `PORT` تزریق می‌کنند. پیش‌فرض ۳۰۰۲ (کنارِ realtimeِ ۳۰۰۱) برای اجرای دستی.
 * چون فقط `config` حق خواندنِ `process.env` را دارد، server.ts پورت را از این‌جا می‌گیرد نه مستقیم.
 */
export const apiServerEnvSchema = z.object({
  PORT: envInt(3002),
});
export type ApiServerEnv = z.infer<typeof apiServerEnvSchema>;

/**
 * ── ★★ اعتماد به پروکسی (M5 گام ۹٫۲) — فقط `apps/api`، عمداً بخشِ جدا ──────────
 *
 * پشتِ nginx، IPِ سوکت **همیشه nginx است**. سقفِ نرخِ api روی `request.ip` کلید
 * می‌خورد، پس بدونِ این پرچم **همه‌ی کاربران یک سطل دارند** — اندازه‌گیری شد: سه IPِ
 * جعلیِ متفاوت، یک شمارنده (۴→۳→۲→۱). یعنی `RATE_LIMIT_OTP_MAX=5` می‌شد «پنج پیامک در
 * دقیقه برای کلِ سایت».
 *
 * ⚠️ فقط وقتی `true` باشد که api از بیرون **مستقیم** در دسترس نیست (چیدمانِ ADR-059:
 * api پورتِ هاست ندارد و فقط از nginx می‌آید) — وگرنه هر کلاینتی با یک هدرِ جعلی سطلِ
 * تازه می‌گیرد. nginx هم به همین دلیل هدر را **بازنویسی** می‌کند، نه اینکه به آن
 * بیفزاید (`infra/nginx/proxy-common.conf`).
 *
 * ⊕ بخشِ جداست (نه فیلدی در `apiServerEnvSchema`) به همان دلیلِ `smsEnvSchema`: کانتینرِ
 * آشتی‌دهی `apiServerEnvSchema` را برای URLِ mock می‌خواهد ولی هیچ درخواستِ HTTPای
 * نمی‌گیرد؛ گاردِ production نباید از او چیزی بخواهد که معنایی برایش ندارد.
 */
export const proxyTrustEnvSchema = z.object({
  TRUST_PROXY: envBoolean("false"),
});
export type ProxyTrustEnv = z.infer<typeof proxyTrustEnvSchema>;

/**
 * ── محدودیتِ نرخِ `apps/api` ─────────────────────────────────────────────
 *
 * ⚠️ store پیش‌فرض **حافظه‌ای** است (تک‌نود). چندنودی → Redis (فاز بعد). سقفِ OTP سخت‌تر است چون
 * درخواستِ OTP پیامک می‌فرستد (هزینه) و سطحِ حمله‌ی enumeration/spam دارد.
 *
 * ★ عددها مالِ **یک IP**‌اند، نه یک کاربر، و در ایران یک IP معمولاً یک اداره است (CGNAT). با ۱۰۰ در دقیقه
 *   دو سه نفر پشتِ یک IP سقف را پر می‌کردند و ورود و باز شدنِ بورد برای همه‌شان از کار می‌افتاد؛ تصمیمِ
 *   مالک بعد از بارِ M7 ۷٫۵: ۱۵۰۰ (یک اداره‌ی ۵۰ نفره، هر نفر ۳۰ درخواست در دقیقه) و ۱۰ پیامک. سقفِ «سیل»
 *   پیش از این است، در لبه: `infra/nginx/zones.conf`.
 */
export const rateLimitEnvSchema = z.object({
  RATE_LIMIT_MAX: envInt(1500),
  RATE_LIMIT_WINDOW_SECONDS: envInt(60),
  RATE_LIMIT_OTP_MAX: envInt(10),
});
export type RateLimitEnv = z.infer<typeof rateLimitEnvSchema>;

/**
 * ── ★ پنلِ ادمین (M6 فاز ۳، [ADR-066](../../../ARCHITECTURE_DECISIONS.md#adr-066)) ─────────
 *
 * پنجره‌ی step-up: بعد از یک OTPِ تازه، staff تا این‌قدر ثانیه می‌تواند عملِ مخرب انجام دهد.
 * **۶۰۰** تصمیمِ مالک است (۱۴۰۵/۰۶/۲۱)، نه حدسِ ما. ⚠️ **per-user است، نه per-session** —
 * توکنِ دزدیده‌شده روی دستگاهِ دیگر هم داخلِ پنجره می‌افتد؛ per-session یعنی claim روی
 * توکن و تغییرِ قرارداد، که عمداً نگرفتیم. مصرف‌کننده: فقط `apps/api` (`requireStepUp`).
 */
export const adminEnvSchema = z.object({
  ADMIN_STEP_UP_SECONDS: envInt(600),
});
export type AdminEnv = z.infer<typeof adminEnvSchema>;

/**
 * ── سقفِ آپلودِ دارایی (`apps/api` فاز ۵) ─────────────────────────────────
 *
 * ★ کفِ مطلقِ سراسریِ سمتِ سرور برای هر آپلود. presign علاوه بر این یک سقفِ **تنگ‌تر per-file**
 * (اندازه‌ی اعلامیِ همان فایل) روی policyِ POST می‌گذارد که MinIO سمتِ سرور اعمالش می‌کند (probe ۳٫۰)؛
 * این عدد سقفی است که اعلامِ کلاینت هم از آن بالاتر نمی‌رود. پیش‌فرض ۱۰MB.
 */
export const uploadEnvSchema = z.object({
  UPLOAD_MAX_BYTES: envInt(10 * 1024 * 1024),
});
export type UploadEnv = z.infer<typeof uploadEnvSchema>;

/**
 * ── پرداخت و اشتراک (`apps/api` — M4 فاز ۳) ────────────────────────────
 *
 * ★★ **پیش‌فرضِ `PAYMENT_PROVIDER` عمداً `mock` است، نه `zarinpal`** — انحرافِ ثبت‌شده از
 * [PLAN §۴](../../../PLAN.md) (M4-D5، [ADR-049](../../../ARCHITECTURE_DECISIONS.md#adr-049)).
 * سندباکسِ زرین‌پال یک سرویسِ **خارجی روی اینترنت** است؛ پیش‌فرض‌کردنش یعنی ماشینِ آفلاین و
 * CIِ بدونِ egress جریانِ پرداختِ مرده دارند — نقضِ P2 و P3.
 *
 * ⚠️ **فیلدهای زرین‌پال عمداً `optional`اند.** اگر `ZARINPAL_MERCHANT_ID` را اجباری کنیم،
 * `pnpm dev` یک merchantِ واقعی می‌خواهد و اولین کاری که هرکس می‌کند گذاشتنِ یک مقدارِ الکی
 * است — و از آن به بعد گیت مرده است (همان هشدارِ سرِ این فایل). اعتبارسنجیِ واقعی‌شان
 * هنگامِ **ساختِ `ZarinpalGateway`** انجام می‌شود، آن هم فقط وقتی provider واقعاً زرین‌پال باشد.
 */
/**
 * ── ★★ پیامک (M5 فازِ ۴٫۵) ────────────────────────────────────────────────
 *
 * ⚠️ **شکلِ قالب این‌جا می‌مانَد و وارد لایه‌ی دامنه نمی‌شود.** `SmsProvider` یک پورت
 * است، دقیقاً مثلِ `PaymentGateway`؛ اگر روزی sms.ir جایش را به کاوه‌نگار بدهد، آنچه
 * عوض می‌شود **همین چند متغیر** است، نه یک خط از منطقِ OTP.
 *
 * ★ `SMS_IR_PARAM_NAME` عمداً متغیر است و ثابت نیست: نامِ پارامتر از **متنِ قالبِ
 * تاییدشده** می‌آید (`#CODE#` ⇒ `CODE`) و اگر روزی قالبِ تازه‌ای با نامِ دیگری تایید
 * شود، پیامک می‌رود ولی **جای کد خالی است** — خطایی که هیچ تستی نمی‌گیردش و فقط
 * گیرنده‌ی واقعی می‌بیندش.
 *
 * ⚠️ کلید و شناسه‌ی قالب `optional`اند چون با `SMS_PROVIDER=mock` لازم نیستند؛ ولی با
 * `smsir` نبودشان **در بوت** می‌شکند (`createSmsIrProvider`) — نه سرِ اولین ورود.
 */
export const smsEnvSchema = z.object({
  SMS_PROVIDER: z.enum(["mock", "smsir"]).default("mock"),
  SMS_IR_API_KEY: z.string().optional(),
  /**
   * شناسه‌ی **عددیِ** قالبِ تاییدشده — عنوانِ قالب نیست.
   *
   * ⚠️ رشته‌ی خالی = تعریف‌نشده. Compose با `${SMS_IR_TEMPLATE_ID:-}` برای providerِ mock
   * **رشته‌ی خالی** می‌فرستد، و `coerce.number("")` صفر است ⇒ «Too small». استکِ
   * production با `SMS_PROVIDER=mock` از فازِ ۴٫۵ تا گام ۹٫۲ اصلاً بوت نمی‌شد — و فقط
   * اجرای واقعیِ compose نشانش داد (بوتِ فازِ ۴٫۵ با env مستقیم بود، نه compose).
   */
  SMS_IR_TEMPLATE_ID: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.coerce.number().int().positive().optional(),
  ),
  /** نامِ پارامتر داخلِ قالب، بدونِ `#` (متنِ قالب: `#CODE#`). */
  SMS_IR_PARAM_NAME: z.string().min(1).default("CODE"),
  SMS_IR_BASE_URL: z.url().default("https://api.sms.ir"),
  /** ⚠️ یک سرویسِ پیامکِ کُند نباید درخواستِ ورود را نگه دارد. */
  SMS_IR_TIMEOUT_MS: envInt(10_000),
});
export type SmsEnv = z.infer<typeof smsEnvSchema>;

export const paymentEnvSchema = z.object({
  PAYMENT_PROVIDER: z.enum(["mock", "zarinpal", "card_transfer"]).default("mock"),
  ZARINPAL_MODE: z.enum(["sandbox", "production"]).default("sandbox"),
  ZARINPAL_MERCHANT_ID: z.string().optional(),
  /**
   * ★ `literal` است نه `enum`: درگاه `IRT` (تومان) را هم می‌پذیرد و اشتباهش یعنی ضریبِ ۱۰
   * روی هر تراکنش (P5). این‌طوری کسی نمی‌تواند با یک متغیرِ محیطی عوضش کند.
   */
  ZARINPAL_CURRENCY: z.literal("IRR").default("IRR"),
  /**
   * ⚠️ **مسیر باید دقیقاً همان مسیرِ ثبت‌شده باشد: `/billing/zarinpal/callback`** — بدونِ
   * `/api/v1`. پیش‌فرضِ اولیه پیشوند داشت و هیچ‌جای api چنین پیشوندی ثبت نمی‌کند؛ یعنی
   * درگاه کاربر را بعد از **پرداختِ واقعی** به یک ۴۰۴ می‌فرستاد و تسویه فقط با
   * آشتی‌دهی (فاز ۷) نجات پیدا می‌کرد. `registerBillingRoutes` حالا در **بوت** می‌شکند
   * اگر این مسیر با route نخوانَد.
   */
  ZARINPAL_CALLBACK_URL: z.url().default("http://localhost:3002/billing/zarinpal/callback"),
  /**
   * ⚠️ **پیش‌فرض صفر، و این یک تصمیمِ حقوقی است نه فنی** (M4-D6): تا وقتی روشن نشده که
   * هم‌بوم در نظامِ مالیاتی ثبت شده و حق دارد VAT بگیرد، عددِ امن صفر است. نرخِ هر فاکتور
   * هنگامِ صدور روی **خودِ فاکتور** منجمد می‌شود، نه بازمحاسبه از این مقدار.
   */
  VAT_PERCENT: envIntFromZero(0),
  /**
   * ریشه‌ی اپِ وب — بازگشت از درگاه به این‌جا ریدایرکت می‌شود (نه به خودِ api).
   *
   * ⚠️ `envOrigin` و نه `z.url()`: یافته‌ی سومِ اولین استقرار (بالا، تعریفِ `envOrigin`).
   */
  WEB_BASE_URL: envOrigin("http://localhost:5173"),

  /**
   * ── ★★ کارت‌به‌کارت/شبا با تاییدِ دستی (M6، [ADR-070](../../../ARCHITECTURE_DECISIONS.md#adr-070)) ──
   *
   * ⚠️ هر چهار مقدار `optional`اند، **به همان دلیلی که فیلدهای زرین‌پال هستند**: با
   * `PAYMENT_PROVIDER=mock` لازم نیستند و اجباری‌کردنشان یعنی `pnpm dev` یک شماره‌ی کارتِ
   * واقعی می‌خواهد ⇒ همه یک مقدارِ الکی می‌گذارند ⇒ گیت می‌میرد. اعتبارسنجیِ واقعی هنگامِ
   * **ساختِ درگاه** انجام می‌شود، آن هم فقط وقتی provider واقعاً `card_transfer` باشد.
   *
   * ★★ **و آن اعتبارسنجی فقط «خالی نباشد» نیست — رقم‌ها هم سنجیده می‌شوند** (Luhn برای کارت،
   * mod-97 برای شبا). دلیلش یک‌بارمصرف‌بودنِ این مقدار است: یک آدم آن را **یک بار** در
   * `.env.production` تایپ می‌کند و از آن به بعد هر مشتری پولش را به همان می‌ریزد. یک رقمِ
   * جابه‌جا یعنی پولِ مشتری به حسابِ **یک غریبه** می‌رود و ما فقط وقتی می‌فهمیم که کسی شکایت
   * کند. با این گارد، همان اشتباه **در بوت** می‌شکند.
   *
   * ⛔ این شماره‌ها **راز نیستند** (به هر مشتری نشان داده می‌شوند) ولی هویتِ مالی‌اند: فقط در
   * `.env.production` می‌نشینند، هرگز در کد، و هرگز لاگ نمی‌شوند.
   */
  CARD_TRANSFER_CARD_NUMBER: z.string().optional(),
  CARD_TRANSFER_SHEBA: z.string().optional(),
  /** ★ نامِ صاحبِ حساب — کاربر **پیش از واریز** با اپِ بانکش تطبیقش می‌دهد. */
  CARD_TRANSFER_HOLDER_NAME: z.string().optional(),
  CARD_TRANSFER_BANK_NAME: z.string().optional(),
  /**
   * تا این مدت بعد از ساختِ فاکتور، نبودِ ادعا **قضاوت نمی‌شود**.
   *
   * ⚠️ پیش‌فرض ۲۴ ساعت است، نه ۲۰ دقیقه‌ی زرین‌پال: کاربر باید به اپِ بانکش برود، و اگر
   * **شبا/پایا** بفرستد تسویه‌اش چرخه‌ای است و می‌تواند روزِ کاری بعد بنشیند.
   */
  CARD_TRANSFER_CLAIM_WINDOW_HOURS: envInt(24),

  /**
   * ── آشتی‌دهی (M4 فاز ۷، ADR-051/ADR-056) ─────────────────────────────
   *
   * ⚠️ **پیش‌فرض خاموش، و این عمدی است.** یک کارِ بازه‌ای که خودش را در هر نود بالا
   * می‌آورد، در استقرارِ چندنودی چند بار هم‌زمان اجرا می‌شود. ایمن **هست** (قفلِ ردیفِ
   * ADR-050 دو تسویه‌ی هم‌زمان را سریالی می‌کند و سنجه‌اش هم همین را اثبات می‌کند) ولی
   * اتلاف است؛ انتخابِ رهبر کارِ M5 است. تا آن‌وقت: `pnpm billing:reconcile`.
   */
  BILLING_RECONCILE_ENABLED: envBoolean("false"),
  BILLING_RECONCILE_INTERVAL_SECONDS: envInt(300),
  /**
   * ★ زیرِ این سن به هیچ ردیفی دست زده نمی‌شود. عددش از یک **مشاهده** می‌آید نه از
   * مستندات: در گام ۱٫۱ یک authorityِ پرداخت‌نشده بعد از ~۲۰ دقیقه منقضی شد.
   */
  BILLING_PENDING_STALE_MINUTES: envInt(20),
  /** بالای این سن **و فقط بعد از دستِ‌کم یک پرسش از درگاه**، ردیف باطل می‌شود. */
  BILLING_PENDING_EXPIRE_HOURS: envInt(72),
  BILLING_RECONCILE_BATCH: envInt(50),
  /**
   * ⚠️ **فرزندخواندگیِ ردیفِ یتیم — پیش‌فرض خاموش.** تنها گامِ آشتی‌دهی است که «حدس»
   * می‌زند کدام پرداختِ درگاه مالِ کدام ردیفِ ماست (فهرستِ `unVerified` شناسه‌ی سفارشِ ما
   * را ندارد). قاعده‌اش سخت است و هر ابهامی را رد می‌کند، ولی تا وقتی روی حسابِ واقعی
   * اثبات نشده، **عملِ آگاهانه‌ی اپراتور** است نه رفتارِ خودکار.
   */
  BILLING_ADOPT_ORPHANS: envBoolean("false"),
});
export type PaymentEnv = z.infer<typeof paymentEnvSchema>;
