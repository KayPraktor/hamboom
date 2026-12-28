import type { Team, User } from "@hamboom/shared-types";
import { createContext, useContext } from "react";

/**
 * قرارداد و hookِ نشست — عمداً جدا از `SessionProvider` (که کامپوننت است) تا هر
 * فایل فقط یک جنس export کند و Fast Refresh تمیز بماند.
 */
/**
 * `suspended` — refresh با `USER_SUSPENDED` رد شد (M6 ۵٫۲، ADR-066 §۴): نه ورود، نه loop به `/login`.
 * `offline` — بعد از چند تلاش هم سرور جواب نداد؛ معلوم نیست کاربر وارد است یا نه، پس به `/login` نمی‌رود.
 */
export type SessionStatus = "loading" | "authenticated" | "anonymous" | "suspended" | "offline";

export interface SessionValue {
  status: SessionStatus;
  user: User | null;
  teams: Team[];
  /** بعد از `verifyOtp` صدا زده می‌شود: `me` را می‌گیرد و نشست را برقرار می‌کند. */
  establish: () => Promise<void>;
  /** تلاشِ دوباره برای بازگرداندنِ نشست، از حالتِ `offline`. */
  retry: () => void;
  /** خروج: نشست در سرور بسته و صفحه از نو باز می‌شود. اگر به سرور نرسید **خطا می‌دهد**. */
  signOut: () => Promise<void>;
}

export const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession باید داخلِ SessionProvider استفاده شود.");
  return value;
}
