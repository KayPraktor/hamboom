import type {
  AddBoardMemberBody,
  AdminFeatureFlag,
  AdminMe,
  AdminSearchResult,
  AdminTeamDetail,
  AdminPaymentDetail,
  AdminPaymentQuery,
  AdminStats,
  AdminStatsQuery,
  AdminPaymentSummary,
  AdminUserBoard,
  ExpireRequest,
  PaymentActionResult,
  ReconcileReport,
  SystemStatus,
  ReconcileRequest,
  RefundRequest,
  RefundResult,
  TransferApproveRequest,
  TransferClaimRequest,
  TransferInstructions,
  TransferRejectRequest,
  AdminUserDetail,
  AdminUserSummary,
  AssetPresignRequest,
  AuditLogEntry,
  AuditLogQuery,
  AssetPresignResponse,
  Board,
  BoardAccessMode,
  BoardMember,
  BoardRole,
  BoardSummary,
  BoardVersion,
  Comment,
  CommentTextBody,
  CommentThread,
  CreateBoardBody,
  CreateBoardVersionBody,
  CreateCommentThreadBody,
  CreateFolderBody,
  CheckoutBody,
  CreateInviteBody,
  CreateTeamBody,
  Folder,
  Invoice,
  Mention,
  OtpRequestBody,
  OtpVerifyBody,
  PatchBoardBody,
  PatchBoardMemberRoleBody,
  PatchFolderBody,
  PatchMemberRoleBody,
  PatchMeBody,
  PatchTeamBody,
  PhoneRevealResult,
  Plan,
  PutAccessBody,
  ReadMentionsBody,
  ResolveLinkBody,
  StepUpVerifyRequest,
  SuspendRequest,
  Subscription,
  Team,
  Template,
  TeamMember,
  TeamRole,
  User,
  UserPublic,
} from "@hamboom/shared-types";

import { isServerAnswer, SdkError } from "./errors.ts";

/**
 * کلاینتِ typedِ REST — گام ۶. typeها همه از `@hamboom/shared-types` (بدونِ تعریفِ موازی)؛ فقط
 * envelopeهای api-محور (پاسخِ verify/me/access) این‌جا **ترکیبِ** DTOها هستند، نه بازتعریفِ آن‌ها.
 *
 * ★ سه قید ([m3-handoff](../../../docs/m3-handoff.md)/فاز ۸): access token در **حافظه** (نه localStorage)؛
 * روی **۴۰۱** یک‌بار refresh + retryِ خودکار (کوکیِ HttpOnly با `credentials:include`)؛ fail-closed.
 */

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface ClientOptions {
  /** ریشه‌ی api، مثلِ `https://api.hamboom.ir` یا `""` برای هم‌مبدأ. */
  baseUrl: string;
  /** تزریق‌پذیر برای تست/محیط (پیش‌فرض: `fetch`ِ سراسری). */
  fetch?: FetchLike;
  /**
   * وقتی سرور refresh را هم رد کرد (نشست واقعاً تمام شد) — کلاینت باید به صفحه‌ی ورود برود.
   * ★ قطعیِ شبکه و خطای خودِ سرور این را صدا **نمی‌زند**؛ همان درخواست خطای قطعی را می‌دهد (`isServerAnswer`).
   * ★ M6 ۵٫۲: `reason.code` کدِ خطای آخرین refresh است اگر سرور یکی داده باشد — `USER_SUSPENDED` یعنی
   * «حساب معلق است»، که رابط باید از «نشست تمام شد» تفکیک کند (ADR-066 §۴). افزودنی و اختیاری.
   */
  onSessionEnded?: (reason?: { code: string }) => void;
}

// ── envelopeهای پاسخ (ترکیبِ DTOها) ──────────────────────────────────────
export interface VerifyResult {
  accessToken: string;
  refreshToken?: string;
  isNewUser: boolean;
  personalTeamId: string;
  user: User | null;
}
export interface MeResult {
  user: User;
  teams: Team[];
}
export interface AccessInfo {
  accessMode: BoardAccessMode;
  linkActive: boolean;
  members: BoardMember[];
}
export interface AccessUpdateResult {
  accessMode: BoardAccessMode;
  linkActive: boolean;
  /** فقط همین‌بار برمی‌گردد (توکنِ خام)؛ برای اشتراک باید کپی شود. */
  linkToken?: string;
}
export interface MentionsResult {
  /** ۵۰ تای آخر، تازه‌ترین اول. */
  items: Mention[];
  /** شمارِ **همه‌ی** خوانده‌نشده‌ها، نه فقط این ۵۰ تا. */
  unread: number;
}
export interface RtTokenResult {
  token: string;
  expiresIn: number;
}
export interface RoleAck {
  userId: string;
  role: BoardRole | TeamRole;
}
export interface CommitResult {
  fileId: string;
  boardId: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  status: string;
}

interface Opts {
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  /** درخواستِ عمومی — نه Bearer، نه retryِ ۴۰۱. */
  noAuth?: boolean;
  redirect?: RequestInit["redirect"];
  /**
   * حالتِ credentialsِ همین یک درخواست — پیش‌فرض `"include"` (کوکیِ refresh).
   *
   * ⚠️⚠️ **هر درخواستی که از مبدأِ ما بیرون می‌رود باید این را `"same-origin"` کند** (M6 ردیفِ ۸٫۶).
   * با `"include"`، مرورگر پاسخِ بین‌مبدأ را فقط وقتی می‌پذیرد که
   * `Access-Control-Allow-Credentials: true` داشته باشد. MinIO آن را به **هر** پاسخی می‌چسباند، آروان
   * (و بیشترِ S3های واقعی) نه — پس همان `fetch` در همه‌ی محیط‌های ما سبز بود و روی production
   * `TypeError: Failed to fetch` می‌داد. تنها مصرف‌کننده‌ی امروز `assets.resolveBlob` است.
   */
  credentials?: RequestInit["credentials"];
  /**
   * ★★ `Idempotency-Key` — **تا M4 فاز ۸ اصلاً وجود نداشت**، و بدونش هیچ POSTی از این
   * کلاینت قابلِ idempotent کردن نبود؛ یعنی مسیرِ پرداخت **دقیقاً** چیزی را که سرور
   * ساخته بود نمی‌توانست استفاده کند.
   *
   * ⚠️ **کلید باید بینِ تلاش‌ها ثابت بمانَد، وگرنه بی‌اثر است.** ساختنِ یک UUIDِ تازه در
   * هر فراخوانی دقیقاً همان حالتِ «بدونِ کلید» است. پس این‌جا **تولید نمی‌شود** — یک
   * کلیدِ خودکار به‌ازای هر call فقط توهمِ ایمنی می‌داد. صاحبِ کلید، ژستِ کاربر است.
   */
  idempotencyKey?: string;
}

export function createClient(options: ClientOptions) {
  const fetchImpl: FetchLike = options.fetch ?? ((u, i) => fetch(u, i));
  const base = options.baseUrl.replace(/\/+$/, "");
  let accessToken: string | null = null;
  // یک refreshِ درحال‌اجرا مشترک است تا چند ۴۰۱ همزمان یک‌بار refresh کنند.
  let refreshing: Promise<boolean> | null = null;

  function buildUrl(path: string, query?: Opts["query"]): string {
    if (!query) return base + path;
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined) p.set(k, String(v));
    const s = p.toString();
    return base + path + (s.length > 0 ? `?${s}` : "");
  }

  function raw(method: string, path: string, opts: Opts): Promise<Response> {
    const headers: Record<string, string> = {};
    if (opts.body !== undefined) headers["content-type"] = "application/json";
    if (accessToken !== null && opts.noAuth !== true)
      headers.authorization = `Bearer ${accessToken}`;
    if (opts.idempotencyKey !== undefined) headers["idempotency-key"] = opts.idempotencyKey;
    return fetchImpl(buildUrl(path, opts.query), {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      // کوکیِ refreshِ HttpOnly در مرورگر — مگر درخواستی که از مبدأِ ما بیرون می‌رود (`Opts.credentials`).
      credentials: opts.credentials ?? "include",
      redirect: opts.redirect,
    });
  }

  // ★ کدِ خطای آخرین refreshِ ردشده — برای `onSessionEnded(reason)`.
  let lastRefreshError: { code: string } | null = null;

  /** `true` توکنِ تازه · `false` سرور گفت نشست تمام است · **خطا** یعنی جوابی نیامد و نشست شاید هنوز زنده است. */
  async function doRefresh(): Promise<boolean> {
    lastRefreshError = null;
    try {
      const body = await parse<{ accessToken?: unknown } | undefined>(
        await raw("POST", "/auth/refresh", { noAuth: true }),
      );
      if (typeof body?.accessToken !== "string") throw new TypeError("پاسخِ refresh توکن نداشت.");
      accessToken = body.accessToken;
      return true;
    } catch (error) {
      if (!isServerAnswer(error)) throw error;
      lastRefreshError = { code: error.code };
      return false;
    }
  }

  /** ⚠️ هرگز دو تا با هم: کوکی یک‌بارمصرف است و سرور دومی را فقط در مهلتِ کوتاهی می‌پذیرد (ADR-081). */
  function refreshOnce(): Promise<boolean> {
    refreshing ??= doRefresh().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  /** یک درخواست + (در صورتِ ۴۰۱) یک refresh و retry. `Response`ِ خام را می‌دهد (برای باینری/redirect). */
  async function rawAuthed(method: string, path: string, opts: Opts): Promise<Response> {
    let res = await raw(method, path, opts);
    if (res.status === 401 && opts.noAuth !== true) {
      if (await refreshOnce()) res = await raw(method, path, opts);
      else options.onSessionEnded?.(lastRefreshError ?? undefined);
    }
    return res;
  }

  async function parse<T>(res: Response): Promise<T> {
    const ct = res.headers.get("content-type") ?? "";
    if (!res.ok) {
      let code = "INTERNAL";
      let message = res.statusText.length > 0 ? res.statusText : "خطای ناشناخته";
      let requestId: string | undefined;
      let details: unknown;
      if (ct.includes("application/json")) {
        const body = (await res.json().catch(() => null)) as {
          error?: { code?: string; message?: string; requestId?: string; details?: unknown };
        } | null;
        if (body?.error) {
          code = body.error.code ?? code;
          message = body.error.message ?? message;
          requestId = body.error.requestId;
          details = body.error.details;
        }
      }
      throw new SdkError(res.status, code, message, requestId, details);
    }
    if (res.status === 204) return undefined as T;
    if (ct.includes("application/json")) return (await res.json()) as T;
    return undefined as T;
  }

  function request<T>(method: string, path: string, opts: Opts = {}): Promise<T> {
    return rawAuthed(method, path, opts).then((res) => parse<T>(res));
  }

  return {
    /** برای بازگرداندنِ نشست از بیرون (مثلاً بعد از verify روی سرور). */
    setAccessToken(token: string | null): void {
      accessToken = token;
    },
    getAccessToken(): string | null {
      return accessToken;
    },

    auth: {
      requestOtp: (body: OtpRequestBody): Promise<{ ok: boolean }> =>
        request("POST", "/auth/otp/request", { body, noAuth: true }),
      /** موفق → access token در حافظه ذخیره می‌شود. */
      async verifyOtp(body: OtpVerifyBody): Promise<VerifyResult> {
        const r = await request<VerifyResult>("POST", "/auth/otp/verify", { body, noAuth: true });
        accessToken = r.accessToken;
        return r;
      },
      /**
       * خروج: سرور نشستِ همین مرورگر را می‌بندد. ⚠️ اگر به سرور نرسید **خطا می‌دهد** و توکن می‌مانَد؛
       * کوکی HttpOnly است و از این‌جا پاک نمی‌شود، پس خروجِ فقط-محلی خروج نیست.
       */
      async logout(): Promise<void> {
        // پاسخِ refreshِ در راه وگرنه توکن را بعد از خروج برمی‌گردانَد.
        await refreshing?.catch(() => undefined);
        await request("POST", "/auth/logout", { noAuth: true });
        accessToken = null;
      },
      /** refreshِ دستی؛ `false` یعنی نشست تمام شده. اگر جوابی نیامد **خطا می‌دهد**: نشست شاید هنوز زنده است. */
      async refresh(): Promise<boolean> {
        const ok = await refreshOnce();
        if (!ok) options.onSessionEnded?.(lastRefreshError ?? undefined);
        return ok;
      },
    },

    me: {
      get: (): Promise<MeResult> => request("GET", "/me"),
      update: (body: PatchMeBody): Promise<{ user: User }> => request("PATCH", "/me", { body }),
    },

    teams: {
      create: (body: CreateTeamBody): Promise<Team> => request("POST", "/teams", { body }),
      get: (id: string): Promise<Team> => request("GET", `/teams/${id}`),
      update: (id: string, body: PatchTeamBody): Promise<Team> =>
        request("PATCH", `/teams/${id}`, { body }),
      members: (id: string): Promise<{ members: TeamMember[] }> =>
        request("GET", `/teams/${id}/members`),
      setMemberRole: (id: string, userId: string, body: PatchMemberRoleBody): Promise<RoleAck> =>
        request("PATCH", `/teams/${id}/members/${userId}`, { body }),
      removeMember: (id: string, userId: string): Promise<void> =>
        request("DELETE", `/teams/${id}/members/${userId}`),
      createInvite: (
        id: string,
        body: CreateInviteBody,
      ): Promise<{
        inviteId: string;
        channel: string;
        destination: string;
        role: string;
        token?: string;
      }> => request("POST", `/teams/${id}/invites`, { body }),
      acceptInvite: (token: string): Promise<{ teamId: string; role: TeamRole }> =>
        request("POST", `/invites/${encodeURIComponent(token)}/accept`),
    },

    folders: {
      list: (teamId: string): Promise<{ folders: Folder[] }> =>
        request("GET", `/teams/${teamId}/folders`),
      create: (teamId: string, body: CreateFolderBody): Promise<Folder> =>
        request("POST", `/teams/${teamId}/folders`, { body }),
      update: (id: string, body: PatchFolderBody): Promise<Folder> =>
        request("PATCH", `/folders/${id}`, { body }),
      remove: (id: string): Promise<void> => request("DELETE", `/folders/${id}`),
    },

    templates: {
      list: (): Promise<{ templates: Template[] }> =>
        request("GET", "/templates", { noAuth: true }),
    },

    boards: {
      list: (query?: {
        q?: string;
        folderId?: string;
        favorite?: boolean;
        /** `true` → سطلِ بازیافت (بوردهای حذف‌شده‌ی مالک)، به‌جای بوردهای زنده. */
        trashed?: boolean;
        /** `nextCursor`ِ صفحه‌ی قبل؛ بی آن، صفحه‌ی اول. */
        cursor?: string;
      }): Promise<{ boards: BoardSummary[]; nextCursor: string | null }> =>
        request("GET", "/boards", { query }),
      create: (body: CreateBoardBody): Promise<Board> => request("POST", "/boards", { body }),
      get: (id: string): Promise<Board> => request("GET", `/boards/${id}`),
      update: (id: string, body: PatchBoardBody): Promise<Board> =>
        request("PATCH", `/boards/${id}`, { body }),
      remove: (id: string): Promise<void> => request("DELETE", `/boards/${id}`),
      restore: (id: string): Promise<Board> => request("POST", `/boards/${id}/restore`),
      duplicate: (id: string): Promise<Board> => request("POST", `/boards/${id}/duplicate`),
      favorite: (id: string): Promise<{ favorite: boolean }> =>
        request("POST", `/boards/${id}/favorite`),
      unfavorite: (id: string): Promise<{ favorite: boolean }> =>
        request("DELETE", `/boards/${id}/favorite`),
      rtToken: (id: string): Promise<RtTokenResult> => request("GET", `/boards/${id}/rt-token`),
      /** بایت‌های snapshotِ بوت، یا `null` اگر بوردی هنوز فشرده نشده. */
      async snapshot(id: string): Promise<Uint8Array | null> {
        const res = await rawAuthed("GET", `/boards/${id}/snapshot`, {});
        if (res.status === 204) return null;
        if (!res.ok) return parse<never>(res); // خطا را می‌اندازد
        return new Uint8Array(await res.arrayBuffer());
      },
      /** تاریخچه، تازه‌ترین اول — editor+ ([ADR-077](../../../ARCHITECTURE_DECISIONS.md#adr-077)). */
      versions: (id: string): Promise<{ versions: BoardVersion[] }> =>
        request("GET", `/boards/${id}/versions`),
      createVersion: (id: string, body: CreateBoardVersionBody): Promise<BoardVersion> =>
        request("POST", `/boards/${id}/versions`, { body }),
      /** بایت‌های یک نسخه (سندِ کاملِ Yjs). */
      async versionSnapshot(id: string, versionId: string): Promise<Uint8Array> {
        const res = await rawAuthed("GET", `/boards/${id}/versions/${versionId}/snapshot`, {});
        if (!res.ok) return parse<never>(res); // خطا را می‌اندازد
        return new Uint8Array(await res.arrayBuffer());
      },
      access: (id: string): Promise<AccessInfo> => request("GET", `/boards/${id}/access`),
      setAccess: (id: string, body: PutAccessBody): Promise<AccessUpdateResult> =>
        request("PUT", `/boards/${id}/access`, { body }),
      addMember: (id: string, body: AddBoardMemberBody): Promise<RoleAck> =>
        request("POST", `/boards/${id}/members`, { body }),
      setMemberRole: (
        id: string,
        userId: string,
        body: PatchBoardMemberRoleBody,
      ): Promise<RoleAck> => request("PATCH", `/boards/${id}/members/${userId}`, { body }),
      removeMember: (id: string, userId: string): Promise<void> =>
        request("DELETE", `/boards/${id}/members/${userId}`),
    },

    /**
     * پرداخت و اشتراک — M4 فاز ۸.
     *
     * ⚠️ **`/billing/zarinpal/callback` عمداً این‌جا نیست.** آن یک مسیرِ **مرورگری** است:
     * درگاه کاربر را با ریدایرکت به آن می‌فرستد و خودش با ریدایرکتِ دوم به اپِ وب پاسخ
     * می‌دهد. صدا زدنش از sdk یعنی تسویه از کلاینتی که هیچ‌وقت آن ریدایرکت را ندیده —
     * و آن‌وقت دو مسیرِ متفاوت برای یک کار داریم.
     */
    billing: {
      /** ★ فهرستِ پلن‌ها **عمومی** است (صفحه‌ی قیمت). تنها precedentش `auth.*` است. */
      plans: (): Promise<{ plans: Plan[] }> => request("GET", "/billing/plans", { noAuth: true }),

      /**
       * شروعِ خرید → `redirectUrl`ی که مرورگر **باید** به آن برود.
       *
       * ★★ `idempotencyKey` را **همان ژستِ کاربر** باید بسازد و در هر retry همان را
       * بفرستد؛ اگر هر بار تازه ساخته شود، دو کلیکِ پیاپی دو فاکتور و دو شماره‌ی فاکتور
       * می‌سازند. مبلغ عمداً در بدنه نیست — کاملاً سمتِ سرور حساب می‌شود (ADR-014).
       */
      checkout: (
        teamId: string,
        body: CheckoutBody,
        opts?: { idempotencyKey?: string },
      ): Promise<{ paymentId: string; redirectUrl: string }> =>
        request("POST", `/teams/${teamId}/billing/checkout`, {
          body,
          idempotencyKey: opts?.idempotencyKey,
        }),

      /**
       * ★ verifyِ دستیِ یک پرداخت — بازیابیِ همان «پول دادم ولی چیزی فعال نشد».
       * همان مسیرِ تسویه‌ی callback را می‌زند، نه یک کپیِ دوم (ADR-055).
       */
      verifyPayment: (paymentId: string): Promise<{ settled: boolean; subscriptionId: string }> =>
        request("POST", `/billing/payments/${paymentId}/verify`),

      /**
       * ── ★★ کارت‌به‌کارت/شبا (ADR-070) ──
       *
       * ★ با `authority` کلید می‌خورد، نه `paymentId`: همان توکنی است که `checkout` در
       *   `redirectUrl` برگردانده، و کاربر از همان صفحه می‌آید.
       * ⚠️ روی نصبی که `PAYMENT_PROVIDER` چیزِ دیگری است ⇒ ۴۰۹ `INVALID_TRANSITION`
       *   (نه ۴۰۴): مسیر هست، این نصب این روشِ پرداخت را ندارد.
       */
      transfer: (authority: string): Promise<TransferInstructions> =>
        request("GET", `/billing/transfer/${authority}`),

      /**
       * «واریز کردم، این هم شماره‌ی پیگیری».
       *
       * ★★ اثرِ واقعی‌اش یک ستون نیست، **منجمدکردنِ ابطالِ خودکار** است: از این لحظه هیچ
       * sweepی این فاکتور را باطل نمی‌کند، هرچقدر هم کهنه شود (ADR-056/ADR-070). برای
       * واریزِ **پایا** که ممکن است روزِ کاری بعد بنشیند، همین تفاوتِ «پول گم شد» و «پول رسید» است.
       * ⊕ ثبتِ دوباره مجاز است — کاربری که اشتباه تایپ کرده باید بتواند تصحیحش کند.
       */
      claimTransfer: (
        authority: string,
        body: TransferClaimRequest,
      ): Promise<TransferInstructions> =>
        request("POST", `/billing/transfer/${authority}/claim`, { body }),

      /** ⚠️ `null` یعنی **تیمِ رایگان**، نه خطا — هر تیمِ تازه دقیقاً همین است. */
      subscription: (teamId: string): Promise<{ subscription: Subscription | null }> =>
        request("GET", `/teams/${teamId}/billing/subscription`),

      invoices: (teamId: string): Promise<{ invoices: Invoice[] }> =>
        request("GET", `/teams/${teamId}/billing/invoices`),

      /** لغو **در پایانِ دوره**، نه بی‌درنگ: مشتری تا آخرِ چیزی که پولش را داده سرویس می‌گیرد. */
      cancel: (teamId: string): Promise<{ subscription: Subscription }> =>
        request("POST", `/teams/${teamId}/billing/cancel`),
    },

    /**
     * ★ پنلِ ادمین — M6 فاز ۳ (ADR-065/066). فقط برای staff؛ غیرِ staff ۴۰۳ می‌گیرد و
     * `RequireStaff`ِ رابط همین را به «دسترسی ندارید» ترجمه می‌کند.
     *
     * ⚠️ این مسیرها در `openapi.json`ِ عمومی نیستند (`internal`، ADR-067 §۵) — تایپشان از
     * `shared-types` می‌آید و `sdk:contract` روی apiِ واقعی می‌سنجدشان.
     */
    admin: {
      /** کیستم؟ + وضعیتِ step-up. */
      me: (): Promise<AdminMe> => request("GET", "/admin/me"),
      /**
       * ردیف‌های audit — keyset: `nextCursor` را در فراخوانیِ بعد بده؛ `null` = پایان. `ipMasked` هرگز
       * IPِ کامل نیست (ADR-067 §۳). فیلترها AND؛ `action` پیشوندی (`staff.`).
       */
      audit: (
        query: Partial<AuditLogQuery> = {},
      ): Promise<{ items: AuditLogEntry[]; nextCursor: string | null }> =>
        request("GET", "/admin/audit", { query }),
      stepUp: {
        /** کدِ step-up به شماره‌ی **خودِ** staff فرستاده می‌شود (همان سقفِ نرخِ OTP). */
        request: (): Promise<{ ok: boolean }> => request("POST", "/admin/step-up/request"),
        /** موفق → `stepUpVerifiedAt` تازه؛ پنجره‌اش `ADMIN_STEP_UP_SECONDS` (per-user). */
        verify: (body: StepUpVerifyRequest): Promise<AdminMe> =>
          request("POST", "/admin/step-up/verify", { body }),
      },
      // ── فاز ۵ — کاربران و تیم‌ها (ADR-066) ──
      /** جست‌وجو: شماره‌ی **کاملِ** `09…`، UUID، یا متن؛ شماره‌ها ماسک‌اند. POST تا عبارت در URL/لاگ ننشیند؛ ممیزی‌شده. */
      search: (q: string, limit?: number): Promise<AdminSearchResult> =>
        request("POST", "/admin/search", { body: limit === undefined ? { q } : { q, limit } }),
      users: {
        get: (id: string): Promise<AdminUserDetail> => request("GET", `/admin/users/${id}`),
        /** نمای پشتیبانی: بوردهای کاربر با نقشِ خودش؛ بازکردنِ بورد با `/b/:id` و نقشِ viewerِ staff. */
        boards: (id: string): Promise<{ items: AdminUserBoard[] }> =>
          request("GET", `/admin/users/${id}/boards`),
        /** شماره‌ی کامل — ممیزی‌شده (`user.phone.reveal`). */
        revealPhone: (id: string): Promise<PhoneRevealResult> =>
          request("POST", `/admin/users/${id}/phone/reveal`),
        /** ★ ۴۲۸ `STEP_UP_REQUIRED` بدونِ OTPِ تازه — اول `stepUp.request/verify`، بعد دوباره. */
        suspend: (id: string, body: SuspendRequest): Promise<AdminUserSummary> =>
          request("POST", `/admin/users/${id}/suspend`, { body }),
        unsuspend: (id: string): Promise<AdminUserSummary> =>
          request("POST", `/admin/users/${id}/unsuspend`),
      },
      teams: {
        get: (id: string): Promise<AdminTeamDetail> => request("GET", `/admin/teams/${id}`),
      },
      // ── فاز ۶ — پرداخت‌ها و استرداد (ADR-068) ──
      /**
       * ⚠️ **هر چهار جهش پشتِ step-up‌اند** (۴۲۸ `STEP_UP_REQUIRED`): verify پول را فعال می‌کند، expire
       * فاکتور را باطل، refund اشتراک را لغو، و reconcile هر سه را با هم.
       */
      payments: {
        /**
         * فهرست — فیلترها AND؛ keyset: `nextCursor` را در فراخوانیِ بعد بده، `null` = پایان.
         * ★ **POST با بدنه** و ممیزی‌شده (`payment.search`): شماره‌ی پیگیری/authorityِ مشتری در URL و لاگ ننشیند.
         */
        list: (
          body: Partial<AdminPaymentQuery> = {},
        ): Promise<{ items: AdminPaymentSummary[]; nextCursor: string | null }> =>
          request("POST", "/admin/payments/search", { body }),
        /** جزئیات + فاکتور + اشتراکِ فعال‌شده؛ `expireBlocked` دلیلِ **سرور** برای غیرفعال‌بودنِ انقضاست. */
        get: (id: string): Promise<AdminPaymentDetail> => request("GET", `/admin/payments/${id}`),
        /** verifyِ دستی — ۲۰۰ برای **هر** نتیجه؛ `outcome` را بخوان، نه فقط کدِ HTTP. */
        verify: (id: string): Promise<PaymentActionResult> =>
          request("POST", `/admin/payments/${id}/verify`),
        /** انقضا — پله‌ی ۳ی ADR-056؛ زودتر از سقف ⇒ ۴۰۹ `INVALID_TRANSITION` با دلیلِ خواندنی. */
        expire: (id: string, body: ExpireRequest): Promise<PaymentActionResult> =>
          request("POST", `/admin/payments/${id}/expire`, { body }),
        /**
         * تاییدِ واریزِ کارت‌به‌کارت (ADR-070) — شماره‌ی مرجع و مبلغی که در **صورت‌حسابِ بانک** دیده شد.
         *
         * ⚠️ دو ۴۰۹ی مشخص دارد و رابط باید تفکیکشان کند: `TRANSFER_REF_TAKEN` یعنی این واریز
         * قبلاً فاکتورِ دیگری را تسویه کرده (نگهبانِ بازپخش)، `TRANSFER_AMOUNT_MISMATCH` یعنی
         * مبلغ با فاکتور نمی‌خواند. اولی «شماره را دوباره بخوان»، دومی «این پولِ فاکتورِ دیگری است».
         */
        approveTransfer: (id: string, body: TransferApproveRequest): Promise<PaymentActionResult> =>
          request("POST", `/admin/payments/${id}/approve-transfer`, { body }),
        /**
         * ردِ ادعای «واریز کردم» (ADR-075) — فقط ادعا پاک می‌شود، پرداخت باطل **نمی‌شود**.
         *
         * ⚠️ `claimedRef` باید همان شماره‌ای باشد که روی صفحه است. ۴۰۹ `CONFLICT` یعنی کاربر در همین فاصله
         * اصلاحش کرده: صفحه را تازه کن و شماره‌ی نو را در صورت‌حساب بگرد، نه اینکه دوباره رد بزنی.
         */
        rejectClaim: (id: string, body: TransferRejectRequest): Promise<PaymentActionResult> =>
          request("POST", `/admin/payments/${id}/reject-claim`, { body }),
        /** استرداد — `manual` (مرجعِ دستی) یا `gateway`؛ زرین‌پال ۴۰۹ `REFUND_UNAVAILABLE` می‌دهد. */
        refund: (id: string, body: RefundRequest): Promise<RefundResult> =>
          request("POST", `/admin/payments/${id}/refund`, { body }),
        /** sweepِ دستی — قفل دستِ تایمر/نودِ دیگر ⇒ ۴۰۹ CONFLICT. `batchSize` سقفِ ۲۵. */
        reconcile: (body: Partial<ReconcileRequest> = {}): Promise<ReconcileReport> =>
          request("POST", "/admin/payments/reconcile", { body }),
      },
      // ── فاز ۷ — آمار و وضعیتِ سیستم (ADR-067) ──
      /**
       * آمارِ محصول — همه از SQLِ خالص، هیچ جدولِ شمارنده‌ای پشتش نیست.
       *
       * ★ سطلِ روزانه‌ی سری‌ها **روزِ تهران** است و `date` لحظه‌ی شروعِ آن روز — پس نما فقط
       *   `formatJalaliShort` می‌زند و هیچ ریاضیِ منطقه‌ای نمی‌کند.
       * ⚠️ `users.activityTracked === false` یعنی هنوز هیچ ردیفی `last_seen_at` ندارد؛ آن‌وقت
       *   `active1d/7d/30d` **نامعلوم**‌اند، نه صفر.
       */
      stats: (query: Partial<AdminStatsQuery> = {}): Promise<AdminStats> =>
        request("GET", "/admin/stats", { query }),
      /**
       * وضعیتِ زنده‌ی زیرساخت — نقاطِ کورِ `/readyz` را دیدنی می‌کند (ADR-067).
       * ⚠️ probeهای شبکه‌ای دارد، پس کندتر از بقیه است (سقفش `ADMIN_SYSTEM_TIMEOUT_MS`).
       * `state: "unknown"` یعنی «نپرسیدیم» (مثلاً Redis پیکربندی نشده)، نه «خراب».
       */
      system: (): Promise<SystemStatus> => request("GET", "/admin/system"),
      /** نمای فقط‌خواندنیِ پرچم‌های قابلیت — امروز عمداً خالی است (M6-D7). */
      featureFlags: (): Promise<{ items: AdminFeatureFlag[] }> =>
        request("GET", "/admin/feature-flags"),
    },

    /** کامنت و منشن — [ADR-078](../../../ARCHITECTURE_DECISIONS.md#adr-078). خواندن viewer+، نوشتن commenter+. */
    comments: {
      threads: (boardId: string): Promise<{ threads: CommentThread[] }> =>
        request("GET", `/boards/${boardId}/threads`),
      create: (boardId: string, body: CreateCommentThreadBody): Promise<CommentThread> =>
        request("POST", `/boards/${boardId}/threads`, { body }),
      mentionable: (boardId: string): Promise<{ users: UserPublic[] }> =>
        request("GET", `/boards/${boardId}/mentionable`),
      reply: (threadId: string, body: CommentTextBody): Promise<Comment> =>
        request("POST", `/threads/${threadId}/comments`, { body }),
      resolve: (threadId: string): Promise<CommentThread> =>
        request("POST", `/threads/${threadId}/resolve`),
      unresolve: (threadId: string): Promise<CommentThread> =>
        request("POST", `/threads/${threadId}/unresolve`),
      edit: (commentId: string, body: CommentTextBody): Promise<Comment> =>
        request("PATCH", `/comments/${commentId}`, { body }),
      /** آخرین پیام که حذف شود، گفت‌وگو هم رفته است. */
      remove: (commentId: string): Promise<void> => request("DELETE", `/comments/${commentId}`),
      myMentions: (): Promise<MentionsResult> => request("GET", "/me/mentions"),
      markMentionsRead: (body: ReadMentionsBody): Promise<void> =>
        request("POST", "/me/mentions/read", { body }),
    },

    links: {
      /** مهمانِ لینک را resolve می‌کند (کاربرِ احرازشده) → گرنتِ ماندگار. */
      resolve: (body: ResolveLinkBody): Promise<{ boardId: string; role: BoardRole }> =>
        request("POST", "/public/boards/resolve", { body }),
    },

    assets: {
      presign: (boardId: string, body: AssetPresignRequest): Promise<AssetPresignResponse> =>
        request("POST", `/boards/${boardId}/assets/presign`, { body }),
      commit: (boardId: string, fileId: string): Promise<CommitResult> =>
        request("POST", `/boards/${boardId}/assets/${fileId}/commit`),
      /**
       * بایت‌های فایل برای نمایش. ⚠️ **`redirect: "follow"`، نه `manual`:** `/assets/:fileId` یک ۳۰۲ به
       * URLِ امضاشده‌ی Object Storage می‌دهد؛ در **مرورگر** `redirect:"manual"` پاسخِ **opaque** (status 0،
       * بی‌هدر) می‌دهد و Location اصلاً خوانده نمی‌شود — در Node نه، پس تستِ mockـیِ قدیمی سبز بود ولی مرورگر
       * می‌شکست (کشفِ M3 گام ۱۱٫۲). با follow، مرورگر ۳۰۲ را دنبال می‌کند (Bearer روی ری‌دایرکتِ بین‌مبدأ حذف
       * می‌شود، URLِ امضاشده به auth نیاز ندارد) و **بایت‌ها** می‌رسند. مصرف‌کننده‌ی مرورگری از این یک
       * `data:` URI می‌سازد (آنیْ لود، بی‌وابستگی به taintِ Object Storage).
       *
       * ★★ **`credentials: "same-origin"`، نه پیش‌فرضِ `"include"`** — ریشه‌ی باگِ «قابِ خالی»ِ اولین استقرار
       * (M6 ردیفِ ۸٫۶). هاپِ دوم بین‌مبدأ است؛ با `"include"` مرورگر از انبار
       * `Access-Control-Allow-Credentials: true` می‌خواهد و بدونش پاسخ را دور می‌ریزد. MinIO آن هدر را
       * می‌دهد، آروان نه — اندازه‌گیری‌شده روی هر دو، و در مرورگر بازتولیدشده با
       * [`storage-cors-proxy.ts`](../../../apps/web/e2e/storage-cors-proxy.ts). هاپِ اول هم‌مبدأ است و با
       * Bearer احراز می‌شود، پس به کوکی نیازی نیست. ⊕ و اصلِ درستش هم همین است: credentials هرگز نباید به
       * مبدأِ یک طرفِ سوم پیشنهاد شود.
       */
      async resolveBlob(fileId: string): Promise<Blob> {
        const res = await rawAuthed("GET", `/assets/${fileId}`, {
          redirect: "follow",
          credentials: "same-origin",
        });
        if (!res.ok) return parse<never>(res); // خطا (۴۰۴/۴۰۳) را می‌اندازد
        return res.blob();
      },
    },
  };
}

export type HamboomClient = ReturnType<typeof createClient>;
