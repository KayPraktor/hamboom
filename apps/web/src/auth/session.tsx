import { isServerAnswer } from "@hamboom/sdk";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { api, setSessionEndedHandler } from "../api/client.ts";
import { clearBoardPreviews } from "../board/board-previews.ts";
import { SessionContext, type SessionStatus, type SessionValue } from "./session-context.ts";

/** خبرِ خروج به تب‌های دیگرِ همین مرورگر: توکنِ حافظه‌ی آن‌ها تا چند دقیقه هنوز معتبر است. */
const SIGNED_OUT_CHANNEL = "hamboom:signed-out";

/**
 * ★ بارگذاریِ کامل، نه `navigate`: کشِ درخواست‌ها، سوکتِ بورد و توکنِ حافظه همه با هم می‌روند و نفرِ بعدی
 * روی همین کامپیوتر چیزی از کاربرِ قبلی نمی‌بیند.
 */
const leavePage = (): void => window.location.assign("/login");

/** انبارِ مرورگری که جواب نمی‌دهد نباید کسی را که خارج شده در صفحه نگه دارد. */
const CLEAR_TIMEOUT_MS = 1_000;

/** فاصله‌ی تلاش‌ها وقتی سرور جواب نمی‌دهد؛ روی هم ۷ ثانیه. */
const RETRY_WAITS_MS = [0, 1_000, 2_000, 4_000];

/**
 * نگهدارنده‌ی نشست — access در حافظه‌ی `sdk`، و این فقط `user`/`teams` را برای UI
 * نگه می‌دارد و وضعیت را از کوکیِ refresh **بازمی‌گرداند**.
 *
 * ⚠️ **StrictMode-safe** ([ADR-032](../../../../ARCHITECTURE_DECISIONS.md#adr-032)):
 * افکت cleanup دارد و با `alive` از به‌روزرسانیِ بعد از unmount جلوگیری می‌کند —
 * پس اجرای دوباره‌ی افکت زیرِ StrictMode بی‌آزار است.
 *
 * قرارداد و `useSession` عمداً در [`session-context.ts`](session-context.ts) اند
 * (این فایل فقط کامپوننت export می‌کند).
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>("loading");
  const [user, setUser] = useState<SessionValue["user"]>(null);
  const [teams, setTeams] = useState<SessionValue["teams"]>([]);

  const applyAnonymous = (reason?: { code: string }): void => {
    setUser(null);
    setTeams([]);
    // ★ M6 ۵٫۲: refreshِ ردشده با USER_SUSPENDED یعنی «حساب معلق»، نه «دوباره وارد شو» (ADR-066 §۴).
    setStatus(reason?.code === "USER_SUSPENDED" ? "suspended" : "anonymous");
  };

  const loadMe = async (): Promise<void> => {
    const me = await api.me.get();
    setUser(me.user);
    setTeams(me.teams);
    setStatus("authenticated");
  };

  // ⚠️ **یکی در هر لحظه.** زیرِ StrictMode افکت دوبار صدا زده می‌شود؛ اگر هر بار `refresh` بزنیم، **دو** چرخشِ
  // توکن با یک کوکی اتفاق می‌افتد و سرور خانواده‌ی refresh را می‌سوزاند. (ریشه هرگز واقعاً unmount نمی‌شود، پس
  // نیازی به گاردِ «alive» نیست.)
  const restoring = useRef(false);

  /**
   * بازگرداندنِ نشست از کوکیِ HttpOnly، با چند تلاش؛ با هر برگشتن به `loading` از نو.
   *
   * ★ فقط **جوابِ سرور** نشست را تمام می‌کند. سروری که جواب نداده درباره‌ی کاربر چیزی نگفته، و فرمِ ورود برای
   * کسی که وارد است یعنی «از حسابت بیرون افتادی».
   * ⚠️ مهلت عمداً ندارد: refreshی که وسطش رها شود شاید در سرور انجام شده باشد، و تلاشِ بعدی با همان کوکی
   * «دزدی» شمرده می‌شود و نشست را می‌سوزاند (ADR-011).
   */
  useEffect(() => {
    if (status !== "loading" || restoring.current) return;
    restoring.current = true;
    const restore = async (): Promise<void> => {
      // ⚠️ handler پیش از refreshِ اول وصل می‌شود تا علتِ ردِ همان refresh (مثلاً USER_SUSPENDED) گم نشود.
      let firstReason: { code: string } | undefined;
      setSessionEndedHandler((reason) => {
        firstReason = reason;
      });
      let restored = false;
      for (const wait of RETRY_WAITS_MS) {
        if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
        try {
          restored ||= await api.auth.refresh();
          if (!restored) return applyAnonymous(firstReason);
          return await loadMe();
        } catch (error) {
          if (isServerAnswer(error)) return applyAnonymous(firstReason);
        }
      }
      // کسی که در این فاصله با کدِ پیامکی وارد شده، وارد می‌مانَد.
      setStatus((now) => (now === "loading" ? "offline" : now));
    };
    void restore().then(() => {
      restoring.current = false;
      // حالا که وضعیتِ اولیه معلوم شد، مرگِ نشستِ بعدی را گوش بده.
      setSessionEndedHandler((reason) => applyAnonymous(reason));
    });
  }, [status]);

  const retry = (): void => setStatus("loading");

  useEffect(() => {
    if (status !== "offline") return;
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [status]);

  useEffect(() => {
    const channel = new BroadcastChannel(SIGNED_OUT_CHANNEL);
    channel.onmessage = leavePage;
    return () => channel.close();
  }, []);

  const value: SessionValue = {
    status,
    user,
    teams,
    establish: loadMe,
    retry,
    signOut: async () => {
      await api.auth.logout();
      await Promise.race([
        clearBoardPreviews(),
        new Promise((resolve) => setTimeout(resolve, CLEAR_TIMEOUT_MS)),
      ]);
      const channel = new BroadcastChannel(SIGNED_OUT_CHANNEL);
      channel.postMessage(null);
      channel.close();
      leavePage();
    },
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
