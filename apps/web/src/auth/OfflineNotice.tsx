import { useSession } from "./session-context.ts";

/**
 * کارتِ «اتصال برقرار نیست». به‌جای صفحه‌ی ورود: از یک قطعی معلوم نمی‌شود کاربر خارج شده یا نه.
 *
 * ★ در گاردِ صفحه‌ها، صفحه‌ی ورود (که `/` هم به آن می‌رسد) و صفحه‌ی دعوت. نشانیِ صفحه عوض نمی‌شود، پس کاربر با
 * وصل‌شدن همان‌جایی است که بود.
 */
export function OfflineNotice() {
  const { retry } = useSession();
  return (
    <div className="card auth-card offline-notice" role="alert">
      <h1>اتصال برقرار نیست</h1>
      <p className="field-hint">
        نتوانستیم به هم‌بوم وصل شویم. اینترنتت را بررسی کن و دوباره امتحان کن.
      </p>
      <button type="button" className="btn btn--primary" onClick={retry}>
        دوباره تلاش کن
      </button>
    </div>
  );
}
