import { describe, expect, it, vi } from "vitest";

import { createClient } from "./client.ts";
import { SdkError } from "./errors.ts";

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

const err = (code: string) => ({ error: { code, message: "پیام", requestId: "req-1" } });

describe("createClient", () => {
  it("خطای §۵ → SdkError با code/status/requestId", async () => {
    const client = createClient({
      baseUrl: "http://x",
      fetch: () => Promise.resolve(json(404, err("BOARD_NOT_FOUND"))),
    });
    await expect(client.boards.get("b1")).rejects.toBeInstanceOf(SdkError);
    await expect(client.boards.get("b1")).rejects.toMatchObject({
      status: 404,
      code: "BOARD_NOT_FOUND",
      requestId: "req-1",
    });
  });

  it("بعد از setAccessToken هدرِ Bearer می‌رود", async () => {
    let seen: RequestInit | undefined;
    const client = createClient({
      baseUrl: "",
      fetch: (_u, i) => {
        seen = i;
        return Promise.resolve(json(200, { boards: [] }));
      },
    });
    client.setAccessToken("tok-1");
    await client.boards.list();
    expect((seen?.headers as Record<string, string>).authorization).toBe("Bearer tok-1");
  });

  it("★ روی ۴۰۱ یک‌بار refresh و retry می‌کند و توکنِ نو را ذخیره می‌کند", async () => {
    const calls: string[] = [];
    let boardHits = 0;
    const client = createClient({
      baseUrl: "",
      fetch: (url, init) => {
        calls.push(`${String(init.method)} ${url}`);
        if (url.endsWith("/auth/refresh"))
          return Promise.resolve(json(200, { accessToken: "new-tok" }));
        boardHits += 1;
        return Promise.resolve(
          boardHits === 1 ? json(401, err("UNAUTHORIZED")) : json(200, { id: "x" }),
        );
      },
    });
    client.setAccessToken("old-tok");
    const board = await client.boards.get("x");
    expect((board as { id: string }).id).toBe("x");
    expect(calls.filter((c) => c.includes("/auth/refresh"))).toHaveLength(1);
    expect(calls.filter((c) => c.includes("/boards/x"))).toHaveLength(2); // ۴۰۱ سپس retry
    expect(client.getAccessToken()).toBe("new-tok");
  });

  it("★ خروج: کوکی همراهش می‌رود و توکنِ حافظه پاک می‌شود", async () => {
    const seen: string[] = [];
    const client = createClient({
      baseUrl: "",
      fetch: (url, init) => {
        const auth = (init.headers as Record<string, string>).authorization ?? "بی‌توکن";
        seen.push(`${String(init.method)} ${url} ${String(init.credentials)} ${auth}`);
        return Promise.resolve(json(200, { ok: true }));
      },
    });
    client.setAccessToken("tok");
    await client.auth.logout();
    expect(seen).toEqual(["POST /auth/logout include بی‌توکن"]);
    expect(client.getAccessToken()).toBeNull();
  });

  it("★★ خروجی که به سرور نرسید خطا می‌دهد و خودش را خروج جا نمی‌زند", async () => {
    const client = createClient({
      baseUrl: "",
      fetch: () => Promise.reject(new TypeError("Failed to fetch")),
    });
    client.setAccessToken("tok");
    await expect(client.auth.logout()).rejects.toThrow("Failed to fetch");
    expect(client.getAccessToken()).toBe("tok");
  });

  it("خروج پشتِ refreshِ در راه می‌ایستد، وگرنه آن پاسخ توکن را بعد از خروج برمی‌گردانَد", async () => {
    let finishRefresh: () => void = () => undefined;
    const order: string[] = [];
    let first = true;
    const client = createClient({
      baseUrl: "",
      fetch: (url) => {
        order.push(url);
        if (url === "/auth/refresh")
          return new Promise((done) => {
            finishRefresh = () => done(json(200, { accessToken: "late" }));
          });
        if (url === "/boards" && first) {
          first = false;
          return Promise.resolve(json(401, err("UNAUTHORIZED")));
        }
        return Promise.resolve(json(200, { boards: [], ok: true }));
      },
    });
    client.setAccessToken("old");
    const listing = client.boards.list();
    await new Promise((tick) => setTimeout(tick, 0));
    const leaving = client.auth.logout();
    await new Promise((tick) => setTimeout(tick, 0));
    expect(order).not.toContain("/auth/logout");
    finishRefresh();
    await Promise.all([listing, leaving]);
    expect(order).toContain("/auth/logout");
    expect(client.getAccessToken()).toBeNull();
  });

  it("refreshِ ناموفق → onSessionEnded صدا می‌شود و ۴۰۱ سطح می‌آید", async () => {
    let ended = false;
    const client = createClient({
      baseUrl: "",
      onSessionEnded: () => {
        ended = true;
      },
      fetch: () => Promise.resolve(json(401, err("UNAUTHORIZED"))),
    });
    client.setAccessToken("old");
    await expect(client.me.get()).rejects.toMatchObject({ status: 401 });
    expect(ended).toBe(true);
  });

  describe("قطعیِ شبکه خروج نیست", () => {
    const lost = () => Promise.reject(new TypeError("Failed to fetch"));
    const gateway = () => Promise.resolve(new Response("<html>502</html>", { status: 502 }));
    const busy = () => Promise.resolve(json(429, err("RATE_LIMITED")));

    it.each([
      ["به سرور نرسید", lost],
      ["۵۰۲ از پروکسی", gateway],
      ["سقفِ نرخ", busy],
      ["پاسخِ ۲۰۰ی بی‌توکن", () => Promise.resolve(new Response("ok", { status: 200 }))],
    ])("★★ refreshِ بی‌جواب خطا می‌دهد و نشست را تمام‌شده جا نمی‌زند: %s", async (_name, reply) => {
      const ended = vi.fn();
      const client = createClient({ baseUrl: "", onSessionEnded: ended, fetch: reply });
      await expect(client.auth.refresh()).rejects.toBeInstanceOf(Error);
      expect(ended).not.toHaveBeenCalled();
    });

    it.each([
      [400, "VALIDATION_ERROR"], // سرور به «کوکی نیست» همین را می‌گوید
      [401, "TOKEN_REUSED"],
    ])("جوابِ %i ِ سرور یعنی نشست واقعاً تمام است", async (status, code) => {
      const ended = vi.fn();
      const client = createClient({
        baseUrl: "",
        onSessionEnded: ended,
        fetch: () => Promise.resolve(json(status, err(code))),
      });
      expect(await client.auth.refresh()).toBe(false);
      expect(ended).toHaveBeenCalledExactlyOnceWith({ code });
    });

    it("★★ وسطِ کار: درخواست خطای خودِ قطعی را می‌دهد و درخواستِ بعدی ادامه می‌دهد", async () => {
      const ended = vi.fn();
      let refreshes = 0;
      const client = createClient({
        baseUrl: "",
        onSessionEnded: ended,
        fetch: (url, init) => {
          if (url === "/auth/refresh") {
            refreshes += 1;
            return refreshes === 1 ? gateway() : Promise.resolve(json(200, { accessToken: "new" }));
          }
          const auth = (init.headers as Record<string, string>).authorization;
          return Promise.resolve(
            auth === "Bearer new" ? json(200, { boards: [] }) : json(401, err("UNAUTHORIZED")),
          );
        },
      });
      client.setAccessToken("old");
      await expect(client.boards.list()).rejects.toMatchObject({ status: 502 });
      expect(ended).not.toHaveBeenCalled();
      await client.boards.list();
      expect(client.getAccessToken()).toBe("new");
    });

    it("خروج پشتِ refreshی که شکست خورد هم انجام می‌شود", async () => {
      let failRefresh: () => void = () => undefined;
      const client = createClient({
        baseUrl: "",
        fetch: (url) => {
          if (url === "/auth/refresh")
            return new Promise((_done, fail) => {
              failRefresh = () => fail(new TypeError("Failed to fetch"));
            });
          return Promise.resolve(
            url === "/auth/logout" ? json(200, { ok: true }) : json(401, err("UNAUTHORIZED")),
          );
        },
      });
      client.setAccessToken("old");
      const listing = client.boards.list().catch(() => "failed");
      await new Promise((tick) => setTimeout(tick, 0));
      const leaving = client.auth.logout();
      failRefresh();
      await leaving;
      expect(await listing).toBe("failed");
      expect(client.getAccessToken()).toBeNull();
    });

    it("★ refreshِ دستی و refreshِ یک درخواست با هم یکی‌اند؛ دو چرخش با یک کوکی نشست را می‌سوزاند", async () => {
      let refreshes = 0;
      let finish: () => void = () => undefined;
      const client = createClient({
        baseUrl: "",
        fetch: (url, init) => {
          if (url === "/auth/refresh") {
            refreshes += 1;
            return new Promise((done) => {
              finish = () => done(json(200, { accessToken: "new" }));
            });
          }
          const auth = (init.headers as Record<string, string>).authorization;
          return Promise.resolve(
            auth === "Bearer new" ? json(200, { boards: [] }) : json(401, err("UNAUTHORIZED")),
          );
        },
      });
      const manual = client.auth.refresh();
      const listing = client.boards.list();
      await new Promise((tick) => setTimeout(tick, 0));
      expect(refreshes).toBe(1);
      finish();
      expect(await manual).toBe(true);
      await listing;
    });
  });

  it("query string درست ساخته می‌شود (فیلترِ فهرست)", async () => {
    let seenUrl = "";
    const client = createClient({
      baseUrl: "http://x",
      fetch: (u) => {
        seenUrl = u;
        return Promise.resolve(json(200, { boards: [] }));
      },
    });
    await client.boards.list({
      q: "سلام",
      folderId: "f1",
      favorite: true,
      trashed: true,
      cursor: "c1",
    });
    const u = new URL(seenUrl);
    expect(u.searchParams.get("q")).toBe("سلام");
    expect(u.searchParams.get("folderId")).toBe("f1");
    expect(u.searchParams.get("favorite")).toBe("true");
    expect(u.searchParams.get("trashed")).toBe("true");
    expect(u.searchParams.get("cursor")).toBe("c1");
  });

  it("verifyOtp توکن را در حافظه ذخیره می‌کند", async () => {
    const client = createClient({
      baseUrl: "",
      fetch: () =>
        Promise.resolve(
          json(200, { accessToken: "at-1", isNewUser: false, personalTeamId: "t", user: null }),
        ),
    });
    await client.auth.verifyOtp({ phone: "09120000000", code: "123456" });
    expect(client.getAccessToken()).toBe("at-1");
  });

  it("۲۰۴ → undefined بدونِ خطای parse", async () => {
    const client = createClient({
      baseUrl: "",
      fetch: () => Promise.resolve(new Response(null, { status: 204 })),
    });
    client.setAccessToken("t");
    await expect(client.boards.remove("x")).resolves.toBeUndefined();
  });

  it("asset.resolveBlob → بایت‌ها را می‌دهد (۳۰۲ با follow دنبال می‌شود؛ در مرورگر manual پاسخِ opaque است)", async () => {
    const client = createClient({
      baseUrl: "",
      // مرورگر ۳۰۲ را دنبال می‌کند و پاسخِ **نهایی** بایت است؛ fetchِ دروغین همان را می‌دهد.
      fetch: () => Promise.resolve(new Response(new Blob(["PNGBYTES"]), { status: 200 })),
    });
    client.setAccessToken("t");
    const blob = await client.assets.resolveBlob("f1");
    await expect(blob.text()).resolves.toBe("PNGBYTES");
  });

  // ★★ M6 ردیفِ ۸٫۶ — ریشه‌ی «قابِ خالی» روی آروان. `resolveBlob` تنها درخواستی است که از مبدأِ ما
  //    بیرون می‌رود (۳۰۲ به انبار). با `credentials: "include"` مرورگر از انبار
  //    `Access-Control-Allow-Credentials: true` می‌خواهد؛ MinIO می‌دهد، آروان نه ⇒ `TypeError`.
  //    ⚠️ این تست فقط **قرارداد** را قفل می‌کند (کدام init به fetch می‌رسد)؛ خودِ رفتارِ مرورگر را
  //    `test:e2e:assets` روی انبارِ سخت‌گیر اثبات می‌کند — fetchِ دروغین CORS ندارد.
  it("★★ resolveBlob با `credentials: same-origin` می‌رود؛ بقیه‌ی درخواست‌ها همچنان `include`", async () => {
    const seen: { url: string; credentials: unknown; redirect: unknown }[] = [];
    const client = createClient({
      baseUrl: "",
      fetch: (url, init) => {
        seen.push({ url, credentials: init.credentials, redirect: init.redirect });
        return Promise.resolve(
          url.startsWith("/assets/")
            ? new Response(new Blob(["x"]), { status: 200 })
            : json(200, { boards: [] }),
        );
      },
    });
    client.setAccessToken("t");
    await client.assets.resolveBlob("f1");
    await client.boards.list();

    expect(seen[0]).toEqual({ url: "/assets/f1", credentials: "same-origin", redirect: "follow" });
    // کوکیِ refresh برای مسیرهای خودِ api همچنان لازم است — این رفع نباید آن را بردارد.
    expect(seen[1]?.credentials).toBe("include");
  });

  it("★ retryِ بعد از ۴۰۱ هم همان `same-origin` را نگه می‌دارد (refresh خودش `include` می‌ماند)", async () => {
    const seen: { url: string; credentials: unknown }[] = [];
    let assetHits = 0;
    const client = createClient({
      baseUrl: "",
      fetch: (url, init) => {
        seen.push({ url, credentials: init.credentials });
        if (url.endsWith("/auth/refresh"))
          return Promise.resolve(json(200, { accessToken: "new" }));
        assetHits += 1;
        return Promise.resolve(
          assetHits === 1
            ? json(401, err("UNAUTHORIZED"))
            : new Response(new Blob(["x"]), { status: 200 }),
        );
      },
    });
    client.setAccessToken("old");
    await client.assets.resolveBlob("f1");

    expect(seen.map((s) => `${s.url} ${String(s.credentials)}`)).toEqual([
      "/assets/f1 same-origin",
      "/auth/refresh include",
      "/assets/f1 same-origin",
    ]);
  });
});

describe("billing — M4 فاز ۸", () => {
  it("★★ `Idempotency-Key` واقعاً روی درخواست می‌رود (تا این فاز اصلاً وجود نداشت)", async () => {
    let seen: RequestInit | undefined;
    const client = createClient({
      baseUrl: "",
      fetch: (_u, i) => {
        seen = i;
        return Promise.resolve(json(200, { paymentId: "p1", redirectUrl: "http://gw/pay" }));
      },
    });
    client.setAccessToken("tok");
    await client.billing.checkout(
      "t1",
      { planCode: "pro", period: "monthly", seats: 1 },
      { idempotencyKey: "gesture-1" },
    );
    expect((seen?.headers as Record<string, string>)["idempotency-key"]).toBe("gesture-1");
  });

  it("بدونِ کلید، هدر اصلاً فرستاده نمی‌شود (نه رشته‌ی خالی)", async () => {
    let seen: RequestInit | undefined;
    const client = createClient({
      baseUrl: "",
      fetch: (_u, i) => {
        seen = i;
        return Promise.resolve(json(200, { paymentId: "p1", redirectUrl: "u" }));
      },
    });
    client.setAccessToken("tok");
    await client.billing.checkout("t1", { planCode: "pro", period: "monthly", seats: 1 });
    expect((seen?.headers as Record<string, string>)["idempotency-key"]).toBeUndefined();
  });

  it("★ `plans()` عمومی است — بدونِ Bearer، حتی وقتی توکن داریم", async () => {
    let seen: RequestInit | undefined;
    const client = createClient({
      baseUrl: "",
      fetch: (_u, i) => {
        seen = i;
        return Promise.resolve(json(200, { plans: [] }));
      },
    });
    client.setAccessToken("tok");
    await client.billing.plans();
    expect((seen?.headers as Record<string, string>).authorization).toBeUndefined();
  });

  it("⚠️ اشتراکِ `null` خطا نیست — تیمِ رایگان دقیقاً همین است", async () => {
    const client = createClient({
      baseUrl: "",
      fetch: () => Promise.resolve(json(200, { subscription: null })),
    });
    await expect(client.billing.subscription("t1")).resolves.toEqual({ subscription: null });
  });

  it("QUOTA_EXCEEDED به SdkError با همان code می‌رسد (نه یک ۵۰۰ی بی‌شکل)", async () => {
    const client = createClient({
      baseUrl: "",
      fetch: () => Promise.resolve(json(409, err("QUOTA_EXCEEDED"))),
    });
    await expect(
      client.billing.checkout("t1", { planCode: "pro", period: "monthly", seats: 1 }),
    ).rejects.toMatchObject({
      status: 409,
      code: "QUOTA_EXCEEDED",
    });
  });
});
