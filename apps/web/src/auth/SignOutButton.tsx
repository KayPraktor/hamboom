import { useState } from "react";

import { useSession } from "./session-context.ts";

/** «خروج». خروجی که به سرور نرسیده باشد خروج نیست، پس به‌جای رفتن به صفحه‌ی ورود گفته می‌شود. */
export function SignOutButton() {
  const { signOut } = useSession();
  const [state, setState] = useState<"idle" | "leaving" | "failed">("idle");
  return (
    <>
      {state === "failed" && (
        <span role="alert" className="field-error">
          خروج انجام نشد و هنوز واردِ حساب هستی؛ اینترنت را ببین و دوباره بزن.
        </span>
      )}
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        disabled={state === "leaving"}
        onClick={() => {
          setState("leaving");
          signOut().catch(() => setState("failed"));
        }}
      >
        خروج
      </button>
    </>
  );
}
