import { createHash, createHmac, randomBytes } from "node:crypto";

/**
 * refreshِ چرخشی با تشخیصِ استفاده‌ی مجدد — [ADR-011](../../../ARCHITECTURE_DECISIONS.md#adr-011).
 *
 * refresh token **مات** (تصادفی، نه JWT) است تا قابلِ ابطال باشد؛ در store فقط **هش**ش می‌ماند
 * (خودِ توکن هرگز ذخیره نمی‌شود). هر چرخش توکنِ نو می‌دهد و قدیمی را «مصرف‌شده» می‌کند.
 *
 * ★★ **تصمیمِ امنیتیِ استفاده‌ی مجدد (تاییدِ مالک ۱۴۰۵/۰۵/۲۸):** توکن **یک‌بارمصرف** است. اگر یک
 * توکنِ **قبلاً‌چرخانده‌شده** دوباره ارائه شود، نشانه‌ی نشت/دزدی است — پس **کلِ خانواده** (همه‌ی
 * چرخش‌های یک ورود) باطل می‌شود، نه فقط ردِ همان یکی. هرکه دوم استفاده کند گیر می‌افتد و ابطال
 * هر دو طرف (کاربر و مهاجم) را بیرون می‌اندازد.
 *
 * ★★ **یک استثنا، جوابِ گم‌شده** ([ADR-081](../../../ARCHITECTURE_DECISIONS.md#adr-081)): سرور چرخانده ولی مرورگر
 * توکنِ تازه را نگرفته، یا دو تب با هم با یک کوکی آمده‌اند. تا `REUSE_GRACE_SECONDS` بعد از چرخش، و فقط تا وقتی
 * توکنِ تازه **مصرف نشده**، توکنِ قبلی **همان** توکنِ تازه را پس می‌گیرد. توکنِ دومی ساخته نمی‌شود، پس دزدی که در
 * مهلت آمده همان توکنِ کاربر را دارد و با چرخشِ بعدی گیر می‌افتد.
 *
 * ⚠️ **قیدِ اتمی‌بودن:** «یافتن + چک + markUsed» باید در **یک تراکنشِ DB** (`SELECT … FOR UPDATE`) باشد، وگرنه دو
 * درخواستِ همزمان هر دو توکن را نچرخیده می‌بینند. نمونه‌ی حافظه‌ای تک‌رشته‌ای است و این مسئله را ندارد.
 */

/** مهلتِ توکنِ قبلی بعد از چرخش. تلاش‌های پشتِ هم ِ وب ۷ ثانیه است؛ بقیه جا برای شبکه‌ای است که دیر خبر می‌دهد. */
export const REUSE_GRACE_SECONDS = 30;

/** رکوردِ نشست در store — پیاده‌سازیِ DBش (`auth_sessions`) فاز ۵. */
export interface SessionRecord {
  /** هشِ توکن — خودِ توکن هرگز ذخیره نمی‌شود. */
  tokenHash: string;
  /** خانواده: همه‌ی چرخش‌های یک ورود. */
  familyId: string;
  sub: string;
  /** زمانِ چرخش (unix seconds، ساعتِ همان سروری که چرخاند)؛ `null` یعنی هنوز مصرف نشده. */
  rotatedAt: number | null;
  /** unix seconds. */
  expiresAt: number;
}

export interface SessionStore {
  /** ★ ردیف را تا پایانِ تراکنش قفل می‌کند. */
  findByHash(tokenHash: string): Promise<SessionRecord | null>;
  /**
   * همان، **بی‌قفل**. ⚠️ توکنِ تازه را فقط با این بخوان: چرخش از قبل توکنِ قبلی را قفل کرده، و خروجِ هم‌زمان همین
   * دو ردیف را به ترتیبِ برعکس قفل می‌کند؛ با قفلِ دوم به بن‌بست می‌رسند.
   */
  peek(tokenHash: string): Promise<SessionRecord | null>;
  insert(record: SessionRecord): Promise<void>;
  markUsed(tokenHash: string, at: number): Promise<void>;
  /** ★★ کلِ خانواده را باطل کن (نشانه‌ی دزدی). */
  burnFamily(familyId: string): Promise<void>;
  /**
   * ★★ **همه‌ی** خانواده‌های یک کاربر را باطل کن — تعلیق (M6،
   * [ADR-066](../../../ARCHITECTURE_DECISIONS.md#adr-066) §۴). تعدادِ نشست‌های **زنده**‌ی باطل‌شده را
   * برمی‌گرداند (نچرخیده و منقضی‌نشده — نه هر ردیفی که دست خورد؛ برای `metadata`ی audit). idempotent: بارِ دوم صفر.
   */
  revokeAllForUser(sub: string): Promise<number>;
}

export class RefreshError extends Error {
  readonly code: "invalid" | "expired" | "reuse";

  // ⚠️ فیلدِ صریح، نه parameter property (strip-only-سازگاری برای اجرای زیرِ Node در apps/api).
  constructor(code: "invalid" | "expired" | "reuse", message: string) {
    super(message);
    this.name = "RefreshError";
    this.code = code;
  }
}

export interface RefreshConfig {
  /** عمرِ refresh (ثانیه). */
  ttlSeconds: number;
  clock?: () => number;
  /** تزریق‌پذیر برای تستِ قطعی. */
  newToken?: () => string;
  newFamilyId?: () => string;
}

export interface RotateConfig extends RefreshConfig {
  /** رازِ سرور؛ توکنِ تازه از توکنِ قبلی **و این** ساخته می‌شود، پس بدونِ آن حدس‌زدنی نیست. */
  successorKey: Uint8Array;
}

const sha256hex = (s: string): string => createHash("sha256").update(s).digest("hex");
const nowSeconds = (clock?: () => number): number => Math.floor((clock?.() ?? Date.now()) / 1000);
const defaultToken = (): string => randomBytes(32).toString("base64url");
const defaultFamily = (): string => randomBytes(16).toString("hex");
/**
 * توکنِ بعدی، همیشه همان برای همان توکنِ قبلی: در store فقط هش هست، پس پس‌دادنِ توکنِ گم‌شده یعنی **دوباره
 * ساختنش**. پیشوند کاربردِ این راز را از امضای JWT جدا می‌کند.
 */
const successorOf = (key: Uint8Array, rawToken: string): string =>
  createHmac("sha256", key).update(`hamboom:refresh-successor:${rawToken}`).digest("base64url");

/** ورودِ نو → خانواده‌ی تازه + توکنِ ریشه. راوِ توکن را برمی‌گرداند (فقط همین‌جا دیده می‌شود). */
export async function startSession(
  store: SessionStore,
  sub: string,
  config: RefreshConfig,
): Promise<string> {
  const token = (config.newToken ?? defaultToken)();
  await store.insert({
    tokenHash: sha256hex(token),
    familyId: (config.newFamilyId ?? defaultFamily)(),
    sub,
    rotatedAt: null,
    expiresAt: nowSeconds(config.clock) + config.ttlSeconds,
  });
  return token;
}

export interface RotateResult {
  sub: string;
  refreshToken: string;
}

/** چرخش — با تشخیصِ استفاده‌ی مجدد (بالا). موفق: توکنِ نو در **همان خانواده**. */
export async function rotateSession(
  store: SessionStore,
  rawToken: string,
  config: RotateConfig,
): Promise<RotateResult> {
  const hash = sha256hex(rawToken);
  const record = await store.findByHash(hash);
  if (record === null) throw new RefreshError("invalid", "refresh نامعتبر است");

  const now = nowSeconds(config.clock);
  const next = successorOf(config.successorKey, rawToken);
  const nextHash = sha256hex(next);

  if (record.rotatedAt !== null) {
    // قدرِ مطلق: ساعتی که عقب رفته نباید مهلت را باز نگه دارد.
    if (Math.abs(now - record.rotatedAt) <= REUSE_GRACE_SECONDS) {
      const successor = await store.peek(nextHash);
      if (successor?.rotatedAt === null) return { sub: record.sub, refreshToken: next };
    }
    // ★★ استفاده‌ی مجدد از توکنِ چرخانده‌شده = نشانه‌ی نشت → کلِ خانواده می‌سوزد.
    await store.burnFamily(record.familyId);
    throw new RefreshError("reuse", "استفاده‌ی مجدد از refresh — کلِ نشست باطل شد");
  }

  if (record.expiresAt <= now) {
    throw new RefreshError("expired", "refresh منقضی شده است");
  }

  await store.markUsed(hash, now);
  await store.insert({
    tokenHash: nextHash,
    familyId: record.familyId,
    sub: record.sub,
    rotatedAt: null,
    expiresAt: now + config.ttlSeconds,
  });
  return { sub: record.sub, refreshToken: next };
}

/**
 * خروجِ کاربر (M7 ۷٫۵): **همین** نشست با همه‌ی چرخش‌هایش بسته می‌شود؛ دستگاه‌های دیگرِ کاربر نه.
 *
 * ★ کلِ خانواده و نه فقط همین توکن: اگر پاسخِ یک چرخش هنوز در راه باشد، مرورگر با توکنِ قدیمی خارج می‌شود
 * و توکنِ تازه زنده می‌مانْد. توکنِ ناشناخته خطا نیست — نشستی که از قبل نیست، بسته است.
 */
export async function endSession(store: SessionStore, rawToken: string): Promise<void> {
  const record = await store.findByHash(sha256hex(rawToken));
  if (record !== null) await store.burnFamily(record.familyId);
}

/** نمونه‌ی حافظه‌ای برای تست — پیاده‌سازیِ DB فاز ۵. */
export function createMemorySessionStore(): SessionStore {
  const byHash = new Map<string, SessionRecord>();
  const find = (h: string) => Promise.resolve(byHash.get(h) ?? null);
  return {
    findByHash: find,
    peek: find,
    insert: (r) => {
      byHash.set(r.tokenHash, { ...r });
      return Promise.resolve();
    },
    markUsed: (h, at) => {
      const r = byHash.get(h);
      if (r) r.rotatedAt = at;
      return Promise.resolve();
    },
    burnFamily: (fam) => {
      for (const [h, r] of byHash) if (r.familyId === fam) byHash.delete(h);
      return Promise.resolve();
    },
    revokeAllForUser: (sub) => {
      let n = 0;
      const now = Math.floor(Date.now() / 1000);
      for (const [h, r] of byHash)
        if (r.sub === sub) {
          byHash.delete(h);
          if (r.rotatedAt === null && r.expiresAt > now) n += 1;
        }
      return Promise.resolve(n);
    },
  };
}
