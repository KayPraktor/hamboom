import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, useLocation } from "@tanstack/react-router";

import { api } from "../api/client.ts";
import { errorMessage } from "../api/error-message.ts";

/**
 * لینکِ اشتراکِ بورد — `/s#<توکن>`. سرور دسترسی را به همین کاربر می‌دهد و بعد خودِ بورد باز می‌شود.
 *
 * ★ توکن بعد از `#` است تا هرگز به سرور نرود: هر کس لاگِ nginx را ببیند، وگرنه کلیدِ بوردها را هم داشت.
 */
export function SharedLinkPage() {
  const linkToken = useLocation({ select: ({ hash }) => hash });
  const link = useQuery({
    queryKey: ["shared-link", linkToken],
    queryFn: () => api.links.resolve({ linkToken }),
    enabled: linkToken !== "",
    retry: false,
  });

  if (link.data !== undefined) {
    return <Navigate to="/b/$boardId" params={{ boardId: link.data.boardId }} replace />;
  }
  if (linkToken !== "" && !link.isError) return <div className="loader">در حال بازکردنِ بورد…</div>;
  return (
    <div className="card">
      <h1>این لینک باز نشد</h1>
      <p className="field-error" role="alert">
        {link.isError ? errorMessage(link.error) : "نشانیِ لینک کامل نیست."}
      </p>
      <p className="field-hint">از کسی که لینک را فرستاده لینکِ تازه بخواه.</p>
      <Link to="/dashboard" className="btn btn--ghost">
        بازگشت به داشبورد
      </Link>
    </div>
  );
}
