import { useState } from "react";

import { SharePanel, type SharePanelProps } from "./SharePanel.tsx";

/** «اشتراک‌گذاری»، گوشه‌ی بالا-انتهای بورد و فقط برای مالک؛ پنل زیرِ خودش باز می‌شود. روی صفحه‌ی باریک فقط آیکون دیده می‌شود. */
export function ShareButton(props: Omit<SharePanelProps, "onClose">) {
  const [open, setOpen] = useState(false);
  return (
    <div className="board-share">
      <button
        type="button"
        className="btn btn--primary board-share__btn"
        title="اشتراک‌گذاری"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <svg
          viewBox="0 0 20 20"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="8" cy="6.5" r="3" />
          <path d="M2.5 16.5c.4-3.2 2.6-5 5.5-5 1.4 0 2.6.4 3.6 1.2M15.5 11.5v5M13 14h5" />
        </svg>
        <span className="board-share__label">اشتراک‌گذاری</span>
      </button>
      {open && <SharePanel {...props} onClose={() => setOpen(false)} />}
    </div>
  );
}
