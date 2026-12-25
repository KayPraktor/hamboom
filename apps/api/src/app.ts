import { randomUUID } from "node:crypto";

import fastifyCookie from "@fastify/cookie";
import fastifyRateLimit from "@fastify/rate-limit";
import { createAssetService } from "@hamboom/assets";
import { assertSmsProviderAllowed, maskPhone } from "@hamboom/auth-core";
import { assertGatewayAllowed, type PaymentGateway } from "@hamboom/billing-core";
import { assertProductionConfig } from "@hamboom/config";
import type { ObjectStore } from "@hamboom/storage";
import Fastify, { type FastifyInstance } from "fastify";
import type pg from "pg";

import { makeStaffGuards } from "./admin-guard.ts";
import { makeRequireAuth } from "./auth-guard.ts";
import { loadApiConfig, secretBytes, type ApiConfig } from "./config.ts";
import { registerErrorHandler } from "./errors.ts";
import { registerIdempotency } from "./idempotency.ts";
import { loggerOptions } from "./logger.ts";
import { createReconcileRecorder, createStalePendingCounter, renderApiMetrics } from "./metrics.ts";
import { createDbPool } from "./plugins/db.ts";
import { cardTransferSettingsFrom, createPaymentGateway } from "./plugins/payment.ts";
import { registerReconcileJob, reconcilePolicyFrom } from "./plugins/reconcile.ts";
import {
  createAssetObjectStore,
  createBackupObjectStore,
  createSnapshotObjectStore,
} from "./plugins/s3.ts";
import { registerAdminStatsRoutes } from "./routes/admin-stats.ts";
import { registerAdminPaymentRoutes, registerAdminRoutes } from "./routes/admin.ts";
import { registerAssetRoutes } from "./routes/assets.ts";
import { registerBillingRoutes } from "./routes/billing.ts";
import { registerAuthRoutes } from "./routes/auth.ts";
import { registerBoardAccessRoutes } from "./routes/board-access.ts";
import { registerBoardRoutes } from "./routes/boards.ts";
import { registerBoardVersionRoutes } from "./routes/board-versions.ts";
import { registerCommentRoutes } from "./routes/comments.ts";
import { registerDocsRoutes } from "./routes/docs.ts";
import { registerFolderRoutes } from "./routes/folders.ts";
import { registerMeRoutes } from "./routes/me.ts";
import { registerTeamRoutes } from "./routes/teams.ts";
import { registerTemplateRoutes } from "./routes/templates.ts";
import { createSmsProvider } from "./sms.ts";

/**
 * `buildApp()` — نمونه‌ی Fastifyِ **تست‌پذیر** (بدونِ `listen`). ماژول M3، فاز ۵.
 *
 * ★ همه‌ی وابستگی‌ها تزریق‌پذیرند (config، db) تا تست بدونِ شبکه اجرا شود.
 */

// ★ `app.db` — استخرِ pg. adapterها رویش سوارند.
declare module "fastify" {
  interface FastifyInstance {
    db: pg.Pool;
    /** فهرستِ مسیرهای ثبت‌شده (`METHOD url`) — گاردِ دریفتِ OpenAPI با این می‌سنجد. */
    registeredRoutes: string[];
    /**
     * ★ مسیرهای زیرِ `/admin` با اعلامِ ممیزی‌شان — گیتِ ۱۶ (M6 فاز ۳٫۷،
     * [`scripts/check-admin-audit.ts`](../../../scripts/check-admin-audit.ts)) از این می‌خواند:
     * هر `POST/PATCH/PUT/DELETE`ی که `audit` نداشته باشد قرمز است (ADR-067 §۲).
     */
    adminRoutes: AdminRouteRecord[];
  }
}

export interface AdminRouteRecord {
  method: string;
  url: string;
  /** نامِ عمل از `audited()`؛ `null` یعنی اعلام نشده. */
  audit: string | null;
}

export interface BuildAppOptions {
  config?: ApiConfig;
  /** استخرِ db تزریق‌پذیر برای تست (وگرنه از config ساخته می‌شود و در onClose بسته می‌شود). */
  db?: pg.Pool;
  /** ObjectStoreِ باکتِ snapshots — تزریق‌پذیر تا تست بدونِ MinIO اجرا شود (وگرنه از config). */
  snapshots?: ObjectStore;
  /** ObjectStoreِ باکتِ assets — تزریق‌پذیر تا تست بدونِ MinIO اجرا شود (وگرنه از config). */
  assets?: ObjectStore;
  /**
   * ★ ObjectStoreِ باکتِ **پشتیبان** — فقط‌خواندنی، برای `GET /admin/system` (M6 ۷٫۴).
   * `null`ِ صریح یعنی «عمداً پیکربندی نشده»؛ نیامدنِ آپشن یعنی «از config بساز».
   */
  backups?: ObjectStore | null;
  /** درگاهِ پرداخت — تزریق‌پذیر تا تست بدونِ شبکه (وگرنه از config، M4 فاز ۵). */
  gateway?: PaymentGateway;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const config = options.config ?? loadApiConfig();
  // ★★ روی configِ **حل‌شده**، نه فقط شاخه‌ی `??` — همان درسِ `assertGatewayAllowed`
  //    پایین: گیتی که فقط مسیرِ پیش‌فرض را ببیند، از تزریق رد می‌شود.
  assertProductionConfig(config);

  const app = Fastify({
    logger: loggerOptions(config.LOG_LEVEL),
    genReqId: () => randomUUID(),
    // ★★ بدونِ این، پشتِ nginx همه‌ی کاربران یک سطلِ نرخ دارند (M5 گام ۹٫۲؛ دلیل و
    //    اندازه‌گیری در `apiServerEnvSchema.TRUST_PROXY`). nginx هدر را بازنویسی می‌کند.
    trustProxy: config.TRUST_PROXY,
  });
  app.decorateRequest("authUser", null);
  app.decorateRequest("staff", null);

  // ★ گاردِ دریفتِ OpenAPI: هر مسیرِ ثبت‌شده جمع می‌شود تا تست ثابت کند همه مستندند.
  //   قبل از ثبتِ هر route اضافه می‌شود (onRoute فقط routeهای بعد از خودش را می‌بیند). HEAD حذف.
  const registeredRoutes: string[] = [];
  const adminRoutes: AdminRouteRecord[] = [];
  app.addHook("onRoute", (route) => {
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    for (const m of methods) {
      if (m === "HEAD") continue;
      registeredRoutes.push(`${m} ${route.url}`);
      // ★ گیتِ ۱۶: هر چه زیرِ `/admin` ثبت شود، با اعلامِ auditش (یا نبودش) جمع می‌شود.
      if (route.url === "/admin" || route.url.startsWith("/admin/")) {
        const action = route.config?.audit?.action;
        adminRoutes.push({
          method: m,
          url: route.url,
          audit: typeof action === "string" && action.length > 0 ? action : null,
        });
      }
    }
  });
  app.decorate("registeredRoutes", registeredRoutes);
  app.decorate("adminRoutes", adminRoutes);

  registerErrorHandler(app);

  // کوکی (برای refreshِ HttpOnly) + محدودیتِ نرخ. قبل از routeها تا سراسری اعمال شوند.
  await app.register(fastifyCookie);
  // ★ خطای ۴۲۹ از راهِ setErrorHandler به شکلِ یکسانِ apiError نگاشت می‌شود (errors.ts).
  await app.register(fastifyRateLimit, {
    max: config.RATE_LIMIT_MAX,
    timeWindow: config.RATE_LIMIT_WINDOW_SECONDS * 1000,
  });

  // Idempotency-Key روی POSTهای احرازشده (گام ۵٫۵) — قبل از routeها تا سراسری اعمال شود.
  registerIdempotency(app, { ttlMs: 24 * 60 * 60 * 1000 });

  const ownsPool = options.db === undefined;
  const pool =
    options.db ??
    createDbPool({
      connectionString: config.DATABASE_URL,
      ssl: config.DATABASE_SSL,
      poolMax: config.DATABASE_POOL_MAX,
    });
  app.decorate("db", pool);
  if (ownsPool) {
    app.addHook("onClose", async () => {
      await pool.end();
    });
  }

  // ── سلامت ──────────────────────────────────────────────────────────
  //
  // ⚠️ دو چیزِ متفاوت‌اند: `/healthz` = «زنده‌ام» · `/readyz` = «ترافیک بده».
  app.get("/healthz", () => ({ status: "ok" }));
  app.get("/readyz", async (_req, reply) => {
    try {
      await pool.query("SELECT 1");
      return { status: "ready" };
    } catch (error) {
      /**
       * ★★ **علت لاگ می‌شود** — M5 گام ۵٫۳.
       *
       * ⚠️ تا امروز این `catch` خطا را کاملاً می‌بلعید: یک نودِ ناسالم فقط ۵۰۳ می‌داد و
       * **هیچ سرنخی** از اینکه چرا. در اندازه‌گیریِ فاز ۵ با میزبانِ غیرقابلِ دسترس، ۲۱
       * ثانیه طول کشید و لاگ **یک کلمه** هم نگفت.
       *
       * ⚠️ فقط `message` می‌رود، نه خودِ خطا: رشته‌ی اتصال (با **رمزِ عبور**) در
       * فیلدهای دیگرِ خطای `pg` می‌تواند باشد و این‌جا P7 هم صدق می‌کند.
       */
      app.log.warn(
        { reason: String((error as Error).message) },
        "readyz: دیتابیس پاسخ نداد — این نود از لودبالانسر خارج می‌شود",
      );
      return reply.code(503).send({ status: "not_ready" });
    }
  });

  // ── ★★ `/metrics` — M5 گام ۵٫۲ (ADR-061) ───────────────────────────
  //
  // ⚠️⚠️ **عمومی نیست، و کنترلش شبکه‌ای است نه توکنی:** این سرویس در
  //    `docker-compose.prod.yml` هیچ پورتی روی هاست ندارد، و nginx مسیرِ `/metrics` را
  //    **پروکسی نمی‌کند** — در `apps/web/src/api-prefixes.ts` صریحاً در `NEVER_PROXIED`
  //    ثبت شده تا گیتِ پروکسی هم آن را «جاافتاده» نشمارد و هم بیرون نبَرَدش.
  const reconcileRecorder = createReconcileRecorder();
  const stalePending = createStalePendingCounter(pool, config.BILLING_PENDING_STALE_MINUTES);
  app.get("/metrics", (_req, reply) => {
    // ⚠️ تازه‌سازی **در پس‌زمینه**؛ scrape هرگز منتظرِ دیتابیس نمی‌مانَد.
    stalePending.refresh();
    return reply.type("text/plain; version=0.0.4").send(
      renderApiMetrics({
        pool: {
          totalCount: pool.totalCount,
          idleCount: pool.idleCount,
          waitingCount: pool.waitingCount,
        },
        poolMax: config.DATABASE_POOL_MAX,
        reconcile: reconcileRecorder.snapshot(),
        stalePending: stalePending.value(),
      }),
    );
  });

  // ── مستندات (عمومی، بدونِ احراز): OpenAPI 3.1 + مرورگرِ سبک ──────────
  registerDocsRoutes(app);

  // ── وابستگی‌های احراز/OTP ───────────────────────────────────────────
  const secret = secretBytes(config);
  // ⚠️ کدِ ثابت فقط در dev و اگر داده شده باشد؛ وگرنه تصادفی.
  const fixedCode = config.APP_ENV === "local" ? config.OTP_DEV_FIXED_CODE : undefined;
  // ★ با `SMS_PROVIDER=mock` کدِ خام در لاگِ سرور چاپ می‌شود (فقط dev، P3: بدونِ حسابِ
  //   پیامکِ واقعی)؛ شماره ماسک. با `smsir` هیچ کدی به لاگ نمی‌رسد — M5 فازِ ۴٫۵.
  const sms = createSmsProvider(config, (phone, code) => {
    app.log.warn(`[SMS mock — فقط dev] کدِ ورود ${code} → ${maskPhone(phone)}`);
  });
  app.log.info(`فرستنده‌ی پیامک: ${sms.name}`);
  // ★★ گیتِ M5 گام ۴٫۱ — بدونِ آن، `APP_ENV=production` با پیامکِ **ساختگی** بالا می‌آید:
  //    هیچ کاربرِ واقعی نمی‌تواند وارد شود و کدِ ورود در لاگ می‌نشیند. در فاز ۲ با یک
  //    اجرای واقعی دیده شد (کد از لاگ خوانده شد، در حالی که APP_ENV=production بود).
  assertSmsProviderAllowed(sms, config.APP_ENV);

  registerAuthRoutes(app, {
    pool,
    sms,
    otpConfig: {
      ttlSeconds: config.OTP_TTL_SECONDS,
      maxAttempts: config.OTP_MAX_ATTEMPTS,
      cooldownSeconds: config.OTP_COOLDOWN_SECONDS,
      fixedCode,
    },
    secret,
    accessTtlSeconds: config.ACCESS_TOKEN_TTL_SECONDS,
    refreshTtlSeconds: config.REFRESH_TOKEN_TTL_SECONDS,
    appEnv: config.APP_ENV,
    otpRateLimit: {
      max: config.RATE_LIMIT_OTP_MAX,
      timeWindow: config.RATE_LIMIT_WINDOW_SECONDS * 1000,
    },
  });

  // ── Object Storage (P4: فقط از راهِ @hamboom/storage) ───────────────
  // یک store به‌ازای هر باکت؛ تزریق‌پذیر تا تست بدونِ MinIO اجرا شود.
  const snapshots = options.snapshots ?? createSnapshotObjectStore(config);
  const assetStore = options.assets ?? createAssetObjectStore(config);
  // ★ M6 ۷٫۴ — فقط‌خواندنی و اختیاری؛ `null` یعنی چکِ پشتیبان «نمی‌دانم» می‌گوید، نه «خراب».
  const backupStore =
    options.backups === undefined ? createBackupObjectStore(config) : options.backups;
  // ★ fileId از نوعِ uuid ساخته می‌شود چون کلیدِ اصلیِ جدولِ `files` است.
  const assetService = createAssetService({
    objectStore: assetStore,
    maxBytes: config.UPLOAD_MAX_BYTES,
    newFileId: () => randomUUID(),
  });

  const requireAuth = makeRequireAuth(secret);
  registerMeRoutes(app, { pool, requireAuth });

  // ── پنلِ ادمین (M6 فاز ۳، ADR-065/066) — داخلِ buildApp، پس از همان گاردهای بوت ────
  // ★ `requireStaff` در هر درخواست از DB می‌خوانَد (fail-closed)؛ `requireStepUp` برای عملِ مخرب
  //   (تعلیق/رفعِ تعلیق از فاز ۵).
  const { requireStaff, requireStepUp } = makeStaffGuards({
    pool,
    stepUpSeconds: config.ADMIN_STEP_UP_SECONDS,
  });
  registerAdminRoutes(app, {
    pool,
    requireAuth,
    requireStaff,
    requireStepUp,
    sms,
    otpConfig: {
      ttlSeconds: config.OTP_TTL_SECONDS,
      maxAttempts: config.OTP_MAX_ATTEMPTS,
      cooldownSeconds: config.OTP_COOLDOWN_SECONDS,
      fixedCode,
    },
    otpRateLimit: {
      max: config.RATE_LIMIT_OTP_MAX,
      timeWindow: config.RATE_LIMIT_WINDOW_SECONDS * 1000,
    },
  });
  registerTeamRoutes(app, {
    pool,
    requireAuth,
    inviteTtlSeconds: 7 * 24 * 60 * 60, // ۷ روز
  });
  registerFolderRoutes(app, { pool, requireAuth });
  registerTemplateRoutes(app, { pool });
  registerBoardRoutes(app, {
    pool,
    requireAuth,
    secret,
    rtTokenTtlSeconds: config.RT_TOKEN_TTL_SECONDS,
    snapshots,
  });
  registerBoardVersionRoutes(app, { pool, requireAuth, snapshots });
  registerBoardAccessRoutes(app, { pool, requireAuth });
  registerCommentRoutes(app, { pool, requireAuth });
  registerAssetRoutes(app, {
    pool,
    requireAuth,
    assets: assetService,
    assetStore,
    assetBucket: config.S3_BUCKET_ASSETS,
  });

  // ── پرداخت و اشتراک (M4 فاز ۵) ──────────────────────────────────────
  // ★★ گیت روی **درگاهِ حل‌شده** اجرا می‌شود، نه فقط روی شاخه‌ی `??`. نگارشِ اول
  //    `options.gateway ?? createPaymentGateway(config)` بود و چون گیت داخلِ
  //    `createPaymentGateway` است، یک درگاهِ **تزریق‌شده** کاملاً از آن رد می‌شد — یعنی
  //    دقیقاً همان ادعای «هر ورودی از یک گیت رد می‌شود» نقض می‌شد.
  // ⊕ `db: pool` فقط برای `card_transfer` معنی دارد: درگاهش به‌جای HTTP از جدولِ خودمان
  //   می‌خوانَد (ADR-070). دو درگاهِ دیگر نادیده‌اش می‌گیرند.
  const resolvedGateway = options.gateway ?? createPaymentGateway(config, { db: pool });
  assertGatewayAllowed(resolvedGateway, config.APP_ENV);
  // ★★ `createPaymentGateway` خودش `assertGatewayAllowed` را صدا می‌زند، پس اگر
  //    `APP_ENV=production` با `PAYMENT_PROVIDER=mock` بالا بیاید **همین‌جا** می‌شکند —
  //    نه سرِ اولین «پرداختِ رایگانِ موفق» در production (ADR-049).
  registerBillingRoutes(app, {
    pool,
    requireAuth,
    gateway: resolvedGateway,
    vatPercent: config.VAT_PERCENT,
    callbackUrl: config.ZARINPAL_CALLBACK_URL,
    webBaseUrl: config.WEB_BASE_URL,
    appEnv: config.APP_ENV,
    callbackRateLimit: {
      max: config.RATE_LIMIT_MAX,
      timeWindow: config.RATE_LIMIT_WINDOW_SECONDS * 1000,
    },
    transfer: cardTransferSettingsFrom(config),
  });

  // ── ★ پرداخت‌ها در پنل (M6 فاز ۶، ADR-068) ───────────────────────────
  // بعد از درگاه ثبت می‌شود چون **همان درگاهِ حل‌شده** را می‌گیرد؛ سیاستِ آشتی‌دهی هم همانِ تایمر است تا
  // نردبانِ انقضای دستی و خودکار یک سقف داشته باشند (ADR-056 پله‌ی ۳).
  registerAdminPaymentRoutes(app, {
    pool,
    requireAuth,
    requireStaff,
    requireStepUp,
    gateway: resolvedGateway,
    reconcilePolicy: reconcilePolicyFrom(config),
    transfer: cardTransferSettingsFrom(config),
  });

  // ── ★ آمار و وضعیتِ سیستم (M6 فاز ۷، ADR-067) ─────────────────────────
  // ★ این‌جا و نه بالاتر: `reconcileRecorder` و انبارها باید از قبل ساخته شده باشند. ضبط‌کننده
  //   `app.decorate` نشده، پس تنها راهِ رسیدنش به یک handler همین تزریق است.
  // ⚠️ `startedAtMs` همین‌جا گرفته می‌شود تا probe بتواند «هنوز نوبتِ اولین آشتی‌دهی نرسیده» را
  //   از «فعال است ولی هرگز اجرا نشده» جدا کند — یک هشدارِ یکسان برای هر دو، روی هر ماشینِ dev
  //   گرگ‌گویی می‌کرد.
  registerAdminStatsRoutes(app, {
    pool,
    requireAuth,
    requireStaff,
    system: {
      pool,
      stores: { assets: assetStore, snapshots, backups: backupStore },
      redis:
        config.REDIS_URL === undefined ? null : { url: config.REDIS_URL, tls: config.REDIS_TLS },
      reconcile: {
        enabled: config.BILLING_RECONCILE_ENABLED,
        intervalSeconds: config.BILLING_RECONCILE_INTERVAL_SECONDS,
        snapshot: () => reconcileRecorder.snapshot(),
      },
      startedAtMs: Date.now(),
      staleBackupHours: config.ADMIN_BACKUP_STALE_HOURS,
      probeTimeoutMs: config.ADMIN_SYSTEM_TIMEOUT_MS,
    },
  });

  // ── آشتی‌دهیِ بازه‌ای (M4 فاز ۷) — **پیش‌فرض خاموش** ─────────────────
  // ★ بعد از routeها ثبت می‌شود چون همان درگاهِ حل‌شده را می‌گیرد؛ یک درگاهِ دوم یعنی
  //   احتمالِ اینکه sweep با درگاهی حرف بزند که پرداخت را نساخته است.
  // ★ ضبط‌کننده تزریق می‌شود تا `/metrics` شمارنده‌های **تجمعی** داشته باشد؛
  //   یک gauge که فقط آخرین اجرا را نشان دهد، `activated` را بینِ دو scrape گم می‌کند.
  registerReconcileJob(app, {
    pool,
    gateway: resolvedGateway,
    config,
    recorder: reconcileRecorder,
  });

  return app;
}
