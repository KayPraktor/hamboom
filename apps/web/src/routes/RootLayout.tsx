import { Link, Outlet } from "@tanstack/react-router";

import { useSession } from "../auth/session-context.ts";
import { SignOutButton } from "../auth/SignOutButton.tsx";
import { MentionsLink } from "../mentions/MentionsLink.tsx";

/**
 * پوسته‌ی ریشه — هدر + محتوای مسیر. جهت از `<html dir="rtl">` می‌آید؛ اینجا فقط
 * logical properties (ADR-016). کاربر + خروج وقتی وارد شده در هدر می‌آید.
 */
export function RootLayout() {
  const { status, user } = useSession();
  return (
    <div className="app-shell">
      <header className="app-header">
        <Link to="/" className="app-header__brand">
          هم‌بوم
        </Link>
        {/* ★ صفحه‌ی قیمت **عمومی** است، پس لینکش به نشست وابسته نیست. */}
        <Link to="/pricing" className="app-header__link">
          پلن‌ها
        </Link>
        {status === "authenticated" && user !== null && (
          <div className="app-header__user">
            <MentionsLink />
            <span>{user.displayName}</span>
            <SignOutButton />
          </div>
        )}
      </header>
      <main className="app-main">
        <Outlet />
      </main>
    </div>
  );
}
