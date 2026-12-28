import type pg from "pg";

import { createLogger, type Logger } from "../log.ts";
import type { AppendedUpdate, UpdateLog } from "./update-log.ts";

/**
 * لاگِ update روی PostgreSQL — جدولِ `board_updates` از
 * [migrationِ ۰۰۰۱](../../../../infra/sql/migrations/0001_realtime_documents.sql).
 *
 * ── ★★ چرا `seq` در **یک** دستور گرفته می‌شود ─────────────────────────
 *
 * وسوسه‌اش این بود: `SELECT max(seq)` بعد `INSERT`. آن دو دستور یعنی یک پنجره‌ی
 * مسابقه بینشان — دو نوشتنِ همزمان هر دو `max` یکسانی می‌بینند و یکی‌شان
 * ایندکسِ یکتا را می‌شکند (یا بدتر، اگر ایندکس نبود، لاگ سوراخ می‌شد).
 *
 * پس `seq` **درونِ همان `INSERT`** محاسبه می‌شود. ایندکسِ یکتای
 * `(board_id, seq)` هم سرِ جایش می‌مانَد و **سدِ دوم** است: اگر باز هم دو نوشتن
 * به هم رسیدند، یکی‌شان خطا می‌گیرد و ما دوباره تلاش می‌کنیم — نه اینکه بی‌صدا
 * روی هم بنویسند. قفلِ صاحبِ گام ۴٫۷ سدِ سوم است، نه جایگزینِ این دو.
 *
 * ── ★★ و چرا `board_snapshots` هم در همان محاسبه هست (گام ۴٫۴) ─────────
 *
 * فشرده‌سازی ردیف‌های قدیمی را **حذف** می‌کند، پس `MAX(seq)`ِ `board_updates`
 * دیگر بلندترین شماره‌ی تاریخِ بورد نیست — و اگر همه‌ی ردیف‌ها فشرده شوند، صفر
 * می‌شود. آن‌وقت updateِ بعدی `seq = 1` می‌گیرد در حالی که snapshot می‌گوید «تا
 * ۵۰۰ در من هست»، و بارگذاریِ بعدی که `seq > 500` می‌خواهد **آن را نمی‌بیند**.
 * ★ هیچ خطایی هم نمی‌دهد؛ فقط کارِ کاربر ناپدید می‌شود. پس شمارنده از
 * `GREATEST(MAX(seq), MAX(seq_upto))` می‌آید.
 *
 * ⚠️ **زمان از ساعتِ دیتابیس خوانده می‌شود** (`RETURNING created_at`)، نه از
 * ساعتِ اپ: `SaveState.at` چیزی است که کاربر می‌بیند، و اگر ساعتِ نودها با هم
 * اختلاف داشته باشند «ذخیره شد در ۱۲:۰۳» روی دو تب دو عدد می‌شود.
 */

/**
 * تلاشِ دوباره روی برخوردِ ایندکسِ یکتا.
 *
 * ⚠️ **این سدِ دوم است، نه راهکارِ همزمانی.** گام ۴٫۴ به‌سختی یاد گرفت که چرا:
 * پایین را بخوان («صفِ هر بورد»).
 */
const MAX_SEQ_RETRIES = 5;
const UNIQUE_VIOLATION = "23505";

/**
 * سقفِ یک دسته. ردیف برای اینکه یک `INSERT` کوتاه بمانَد، و بایت برای اینکه چند جای‌گذاریِ
 * بزرگِ هم‌زمان یک پیامِ ده‌ها مگابایتی به دیتابیس نسازد.
 */
const MAX_BATCH_ROWS = 256;
const MAX_BATCH_BYTES = 4 * 1024 * 1024;

/** زمانِ آخرین کارِ هر بورد حداکثر هر این‌قدر یک بار نوشته می‌شود؛ پایین («زمانِ آخرین کار»). */
export const ACTIVITY_WINDOW_MS = 5_000;

/**
 * خطایی که از **خودِ یک ردیف** می‌آید (کلاس‌های ۲۲ و ۲۳ِ SQLSTATE: داده‌ی نامعتبر، نقضِ قید)، نه از
 * قطع‌شدنِ دیتابیس. فقط این‌ها ارزشِ «ردیف به ردیف دوباره بنویس» را دارند.
 */
function isRowError(cause: unknown): boolean {
  const code = (cause as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^2[23]/.test(code);
}

/** یک تغییرِ منتظرِ نوشتن. */
interface QueuedAppend {
  bytes: Buffer;
  user: string | null;
  resolve: (appended: AppendedUpdate) => void;
  reject: (cause: unknown) => void;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * ★★ **دوام نباید به یک فیلدِ ممیزی گره بخورد.**
 *
 * `origin_user_id` ستونِ `uuid` است (PLAN بخش ۶؛ M3 رویش FK می‌گذارد)، ولی
 * `sub`ِ توکن لزوماً uuid نیست. اولین بار که این پیش آمد، **هر** appendی با
 * `invalid input syntax for type uuid` می‌افتاد — یعنی پایداری کامل خراب بود،
 * در حالی که همه‌ی تست‌های واحد سبز بودند (لاگِ حافظه‌ای uuid نمی‌فهمد).
 *
 * ⚠️ تستِ SIGKILL این را گرفت، نه بازبینی. درسش: هر ستونی که **لازمِ** دوام
 * نیست، نباید بتواند دوام را بشکند.
 */
export function auditableUserId(sub: string | null): string | null {
  return sub !== null && UUID.test(sub) ? sub : null;
}

export interface PostgresUpdateLogOptions {
  /** استخرِ مشترک — [`createPgPool`](./pg-pool.ts). */
  pool: pg.Pool;
  logger?: Logger;
}

export function createPostgresUpdateLog({
  pool,
  logger = createLogger(),
}: PostgresUpdateLogOptions): UpdateLog {
  /** فقط یک بار هشدار بده — وگرنه هر update یک خط لاگ می‌شود. */
  let warnedAboutSub = false;

  /**
   * ★★ **صفِ هر بورد — کشفِ گران‌قیمتِ گام ۴٫۴.**
   *
   * سنجه‌ی ۵۰۰ updateِ واقعی نشان داد **۴۳ تا از ۵۰۰** append گم می‌شوند. علتش
   * ساده و مهلک است: `seq` از `GREATEST(MAX(seq), …) + 1` می‌آید، و دو
   * تراکنشِ همزمان زیرِ `READ COMMITTED` **ردیفِ commitنشده‌ی هم را نمی‌بینند**،
   * پس هر دو یک عدد می‌گیرند. یکی می‌نشیند، آن یکی به ایندکسِ یکتا می‌خورد.
   * با ۵۰۰ نوشتنِ همزمان این تصادف نادر نیست — قاعده است؛ پنج تلاش تمام می‌شود
   * و update **از بین می‌رود**.
   *
   * ⚠️ و در تستِ گام ۴٫۳ هرگز دیده نمی‌شد: آنجا **یک** update بود. همزمانی
   * چیزی است که فقط با بار دیده می‌شود.
   *
   * ★ پس تخصیصِ `seq` برای هر بورد **سریالی** است. سه سود دارد:
   *   ۱. برخورد از بین می‌رود، نه اینکه با تلاشِ بیشتر پنهان شود.
   *   ۲. ترتیبِ نوشتن = ترتیبِ رسیدن، پس `since` هم همان ترتیب را می‌دهد.
   *   ۳. `room.seq` دیگر عقب نمی‌رود (پیش‌تر یک appendِ کندترِ با seqِ کوچک‌تر
   *      عددِ بزرگ‌ترِ قبلی را بازمی‌نوشت و «ذخیره شد» پس می‌رفت).
   * بوردهای مختلف همچنان کاملاً موازی‌اند، چون صف **به‌ازای بورد** است.
   *
   * ── ★★ و هر چه حینِ یک نوشتن برسد **با هم** می‌رود (M7 ۷٫۵، [ADR-079](../../../../ARCHITECTURE_DECISIONS.md#adr-079)) ──
   *
   * تا اینجا این صف «یکی‌یکی» بود و هزینه‌اش «اشکالی ندارد» نوشته شده بود. بارِ ۵۰ نفره نشان
   * داد دارد: هر نوشتن منتظرِ دیسک می‌مانَد، پس یک بورد از ~۱۹۰ تغییر در ثانیه بیشتر نمی‌کشید و
   * بالاترش تاخیر **بی‌کران** بالا می‌رفت (میانه‌ی ۲ تا ۶ ثانیه)، با پردازنده‌ای که پر نبود.
   * حالا اولین تغییرِ یک بوردِ آرام مثلِ قبل بی‌معطلی و تنها می‌رود، و فقط آنهایی که پشتِ یک
   * نوشتنِ در جریان مانده‌اند یک دستور می‌شوند.
   *
   * ⚠️ ADR-009 دست نخورده: هیچ `append`ی پیش از commitِ دستورِ **خودش** resolve نمی‌شود.
   * ⚠️ یک دستور یعنی یک سرنوشت، پس ردیفِ خرابِ یک نفر (کاربری که وسطِ کار حذف شده) کلِ دسته را
   *    رد می‌کند؛ آن‌وقت و فقط آن‌وقت دسته ردیف به ردیف نوشته می‌شود تا بقیه قربانی نشوند.
   * ⚠️ ایندکسِ یکتا و تلاشِ دوباره **نمی‌مانند برای زینت**: این صف فقط داخلِ یک
   *    فرایند است. دو نودِ همزمان باز هم به هم می‌رسند.
   */
  const waiting = new Map<string, QueuedAppend[]>();

  /** تا وقتی چیزی مانده بنویس. وجودِ کلید در نقشه یعنی «نوشتنی در جریان است». */
  async function drain(boardId: string, first: QueuedAppend): Promise<void> {
    const queue: QueuedAppend[] = [];
    waiting.set(boardId, queue);
    let batch = [first];
    while (batch.length > 0) {
      await settle(boardId, batch);
      batch = takeBatch(queue);
    }
    // صف را رها کن وقتی خالی شد، وگرنه نقشه به تعدادِ بوردهای دیده‌شده رشد می‌کند.
    waiting.delete(boardId);
  }

  function takeBatch(queue: QueuedAppend[]): QueuedAppend[] {
    let bytes = 0;
    let count = 0;
    for (const item of queue) {
      bytes += item.bytes.byteLength;
      // ★ اولی همیشه می‌رود، حتی اگر خودش از سقف بزرگ‌تر باشد.
      if (count === MAX_BATCH_ROWS || (count > 0 && bytes > MAX_BATCH_BYTES)) break;
      count++;
    }
    return queue.splice(0, count);
  }

  /** یک دسته را بنویس و جوابِ **هر** صدازننده را بده. هرگز reject نمی‌شود، پس صف نمی‌خوابد. */
  async function settle(boardId: string, batch: QueuedAppend[]): Promise<void> {
    try {
      const appended = await insert(boardId, batch);
      batch.forEach((item, i) => item.resolve(appended[i]!));
    } catch (cause) {
      if (batch.length > 1 && isRowError(cause)) {
        for (const item of batch) await settle(boardId, [item]);
        return;
      }
      for (const item of batch) item.reject(cause);
    }
  }

  /**
   * ★ **زمانِ آخرین کار** (`boards.last_activity_at`) — ترتیبِ بوردها در صفحه‌ی اول. تا امروز هیچ‌کس بعد از ساختِ
   * بورد عوضش نمی‌کرد، پس آن ترتیب در عمل «تازه‌ساخته‌ها اول» بود.
   *
   * ⚠️ **دستورِ جدا و بعد از commit، نه داخلِ همان `INSERT`:** ردیفِ بورد را api هم عوض می‌کند (نام، دسترسی، سطل) و
   *    قفلش می‌توانست «ذخیره شد» را نگه دارد یا بیندازد. ستونی که لازمِ دوام نیست، نباید بتواند دوام را بشکند
   *    (همان درسِ `auditableUserId`). بدترین حالتِ شکستش یک جای اشتباه در فهرست است، تا تغییرِ بعدی.
   * ⚠️ **و حداکثر هر `ACTIVITY_WINDOW_MS` یک بار:** این ستون ایندکس دارد، پس هر نوشتنش همه‌ی ایندکس‌های `boards` را
   *    هم می‌نویسد؛ برای هر حرکتِ قلم گران است و برای مرتب‌کردنِ یک فهرست بی‌فایده.
   */
  const recentlyActive = new Set<string>();

  /** هرگز پرت نمی‌کند، حتی هم‌زمان: از وسطِ جواب‌دادن به یک دسته صدا زده می‌شود. */
  async function noteActivity(boardId: string): Promise<void> {
    if (recentlyActive.has(boardId)) return;
    recentlyActive.add(boardId);
    // `unref`: این تایمر نباید خاموشیِ سرور را معطل کند.
    setTimeout(() => recentlyActive.delete(boardId), ACTIVITY_WINDOW_MS).unref();
    try {
      await pool.query("UPDATE boards SET last_activity_at = now() WHERE id = $1", [boardId]);
    } catch (cause) {
      logger.warn("زمانِ آخرین کارِ بورد نوشته نشد", { boardId, error: String(cause) });
    }
  }

  /** خودِ نوشتن — یک دستور برای کلِ دسته، ردیف‌ها به ترتیبِ رسیدن. */
  async function insert(boardId: string, batch: QueuedAppend[]): Promise<AppendedUpdate[]> {
    const params: unknown[] = [boardId];
    const values = batch.map((item, i) => {
      const at = params.push(item.bytes, item.bytes.byteLength, item.user);
      return `(${String(i + 1)}, $${String(at - 2)}::bytea, $${String(at - 1)}::int, $${String(at)}::uuid)`;
    });

    for (let attempt = 1; attempt <= MAX_SEQ_RETRIES; attempt++) {
      try {
        const result = await pool.query<{ seq: string; created_at: Date }>(
          `INSERT INTO board_updates (board_id, seq, payload, byte_size, origin_user_id)
             SELECT $1,
                    GREATEST(
                      COALESCE((SELECT MAX(seq) FROM board_updates WHERE board_id = $1), 0),
                      COALESCE((SELECT MAX(seq_upto) FROM board_snapshots WHERE board_id = $1), 0)
                    ) + v.ord,
                    v.payload, v.byte_size, v.origin_user_id
               FROM (VALUES ${values.join(", ")}) AS v(ord, payload, byte_size, origin_user_id)
             RETURNING seq, created_at`,
          params,
        );

        if (result.rows.length !== batch.length) {
          throw new Error("‏[hamboom] INSERT به تعدادِ دسته ردیف برنگرداند.");
        }
        // ★ Postgres ترتیبِ `RETURNING` را قول نمی‌دهد؛ ترتیبِ دسته همان ترتیبِ `seq` است.
        return result.rows
          .map((row) => ({ seq: Number(row.seq), at: row.created_at.getTime() }))
          .sort((a, b) => a.seq - b.seq);
      } catch (cause) {
        const code = (cause as { code?: string } | null)?.code;
        // ★ فقط برخوردِ `seq` تلاشِ دوباره دارد؛ هر خطای دیگری باید بالا برود،
        //   وگرنه یک خرابیِ واقعیِ دیتابیس پشتِ چند تلاش پنهان می‌شود.
        if (code !== UNIQUE_VIOLATION || attempt === MAX_SEQ_RETRIES) throw cause;
      }
    }

    throw new Error("‏[hamboom] گرفتنِ seq بعد از چند تلاش نشد.");
  }

  return {
    append(boardId, payload, originUserId) {
      const user = auditableUserId(originUserId);
      if (originUserId !== null && user === null && !warnedAboutSub) {
        warnedAboutSub = true;
        // ★ ساکت نمی‌مانَد: ممیزی از دست می‌رود و باید دیده شود — ولی دوام
        //   قربانیِ آن نمی‌شود.
        logger.warn("‏sub توکن uuid نیست؛ origin_user_id خالی ثبت می‌شود", { boardId });
      }
      return new Promise((resolve, reject) => {
        const item: QueuedAppend = {
          bytes: Buffer.from(payload),
          user,
          resolve: (appended) => {
            resolve(appended);
            // `null` یعنی خودِ سرور نوشته (جبرانِ صاحبِ تازه)، و آن کارِ کسی نیست.
            if (originUserId !== null) void noteActivity(boardId);
          },
          reject,
        };
        const queue = waiting.get(boardId);
        if (queue) queue.push(item);
        else void drain(boardId, item);
      });
    },

    async since(boardId, afterSeq, uptoSeq) {
      // ★ کرانِ بالا در خودِ SQL، نه در JS: بازه‌ی بزرگ نباید بی‌خود از سیم رد شود.
      const result = await pool.query<{ payload: Buffer }>(
        `SELECT payload FROM board_updates
         WHERE board_id = $1 AND seq > $2 AND ($3::bigint IS NULL OR seq <= $3::bigint)
         ORDER BY seq ASC`,
        [boardId, afterSeq, uptoSeq ?? null],
      );
      return result.rows.map((row) => new Uint8Array(row.payload));
    },

    async latestSeq(boardId) {
      // ⚠️ همان دلیلِ `GREATEST` در `append` — ردیف‌های فشرده‌شده دیگر اینجا نیستند.
      const result = await pool.query<{ max: string | null }>(
        `SELECT GREATEST(
                  COALESCE((SELECT MAX(seq) FROM board_updates WHERE board_id = $1), 0),
                  COALESCE((SELECT MAX(seq_upto) FROM board_snapshots WHERE board_id = $1), 0)
                ) AS max`,
        [boardId],
      );
      return Number(result.rows[0]?.max ?? 0);
    },

    async prune(boardId, uptoSeq) {
      const result = await pool.query(
        "DELETE FROM board_updates WHERE board_id = $1 AND seq <= $2",
        [boardId, uptoSeq],
      );
      return result.rowCount ?? 0;
    },

    // ⚠️ عمداً `close` ندارد: استخر دیگر مالِ این لاگ نیست، مالِ صدازننده است
    //    (`main.ts`). چیزی که مالکش نیستی را نبند — کاتالوگ هم روی همان استخر است.
  };
}
