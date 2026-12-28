import { Navigate, useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";

import "./return-to.ts";
import { OfflineNotice } from "./OfflineNotice.tsx";
import { useSession } from "./session-context.ts";
import { SuspendedNotice } from "./SuspendedNotice.tsx";

/**
 * گاردِ مسیرهای نیازمندِ ورود. تا وقتی نشست در حالِ بازیابی است، loader؛ اگر
 * anonymous شد، به `/login`؛ وگرنه محتوا.
 *
 * ⚠️ این فقط **راحتیِ UI** است — گیتِ واقعی سرور است (هر درخواستِ api توکن
 * می‌خواهد و ۴۰۱ می‌دهد). این صفحه‌ی محافظت‌شده را زودتر پنهان می‌کند، نه اینکه
 * امنیت را تامین کند.
 *
 * `returnHere` برای صفحه‌هایی است که کسی از بیرون با لینک می‌رسد (بورد، لینکِ اشتراک): بعد از ورود همان‌جا برمی‌گردد. روی صفحه‌هایی که
 * دکمه‌ی «خروج» دارند نه، وگرنه نفرِ بعدیِ همان مرورگر به صفحه‌ی نفرِ قبلی می‌رسید.
 */
export function RequireAuth({
  children,
  returnHere = false,
}: {
  children: ReactNode;
  returnHere?: boolean;
}) {
  const { status } = useSession();
  const router = useRouter();
  if (status === "loading") {
    return <div className="loader">در حال بارگذاری…</div>;
  }
  if (status === "anonymous") {
    return returnHere ? (
      <Navigate to="/login" state={{ returnTo: router.state.location.href }} replace />
    ) : (
      <Navigate to="/login" />
    );
  }
  if (status === "suspended") {
    // ★ M6 ۵٫۲ (ADR-066 §۴): بدونِ Navigate به /login — آن‌جا OTPِ بی‌صدا فقط کاربر را سردرگم می‌کند.
    return <SuspendedNotice />;
  }
  if (status === "offline") return <OfflineNotice />;
  return <>{children}</>;
}
