import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { api } from "../api/client.ts";
import { errorMessage } from "../api/error-message.ts";
import { OfflineNotice } from "../auth/OfflineNotice.tsx";
import "../auth/return-to.ts";
import { useSession } from "../auth/session-context.ts";

/**
 * پذیرشِ دعوت — `/invite#<توکن>`. اگر وارد شده باشد، خودکار می‌پذیرد و به داشبورد
 * می‌رود؛ وگرنه اول باید وارد شود.
 *
 * ★ توکن بعد از `#` است تا نشانیِ صفحه و `Referer` آن را به لاگِ nginx نبرند؛ همان قاعده‌ی [`SharedLinkPage`](../board/SharedLinkPage.tsx).
 * خودِ درخواستِ پذیرش هنوز توکن را در مسیر دارد (قراردادِ M3)، ولی توکن فقط برای شماره‌ی دعوت‌شده کار می‌کند.
 *
 * ⚠️ StrictMode-safe: `done` ref مانعِ پذیرشِ دوباره در اجرای دوگانه‌ی افکت است.
 */
export function InviteAcceptPage() {
  const token = useLocation({ select: ({ hash }) => hash });
  if (token === "") return <InviteError message="نشانیِ دعوت کامل نیست. لینک را کامل کپی کن." />;
  // عوض‌شدنِ بخشِ بعد از `#` صفحه را از نو بار نمی‌کند؛ بدونِ `key` لینکِ درستی که در همین تب باز شود نادیده می‌مانْد.
  return <AcceptInvite key={token} token={token} />;
}

function InviteError({ message }: { message: string }) {
  return (
    <div className="card">
      <h1>پیوستن به تیم</h1>
      <p className="field-error" role="alert">
        {message}
      </p>
      <Link to="/dashboard" className="btn btn--ghost">
        بازگشت به داشبورد
      </Link>
    </div>
  );
}

function AcceptInvite({ token }: { token: string }) {
  const { status, establish } = useSession();
  const navigate = useNavigate();
  const here = useLocation({ select: ({ href }) => href });
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);

  useEffect(() => {
    if (status !== "authenticated" || done.current) return;
    done.current = true;
    void (async () => {
      try {
        await api.teams.acceptInvite(token);
        await establish();
        await navigate({ to: "/dashboard" });
      } catch (e) {
        setError(errorMessage(e));
      }
    })();
  }, [status, token, establish, navigate]);

  if (status === "loading") {
    return <div className="loader">در حال بارگذاری…</div>;
  }

  if (status === "offline") return <OfflineNotice />;

  if (status === "anonymous") {
    return (
      <div className="card">
        <h1>پیوستن به تیم</h1>
        <p className="field-hint">
          برای پذیرشِ دعوت اول وارد شوید؛ بعد از ورود همین‌جا ادامه می‌یابد.
        </p>
        <Link to="/login" state={{ returnTo: here }} className="btn btn--primary">
          ورود
        </Link>
      </div>
    );
  }

  if (error !== null) return <InviteError message={error} />;
  return <div className="loader">در حال پذیرش…</div>;
}
