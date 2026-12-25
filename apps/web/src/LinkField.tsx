import { useRef, useState } from "react";

/** لینکی که کاربر باید برای کسِ دیگری بفرستد. با لینکِ تازه `key` هم عوض شود، وگرنه «کپی شد» از لینکِ قبلی می‌مانَد. */
export function LinkField({ link, label }: { link: string; label: string }) {
  const fieldRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // کلیپ‌بورد روی http یا با اجازه‌ی ردشده در دسترس نیست؛ متنِ انتخاب‌شده با Ctrl+C کپی می‌شود.
      fieldRef.current?.select();
    }
  };
  return (
    <div className="link-field">
      <input
        ref={fieldRef}
        className="input input--sm link-field__text"
        dir="ltr"
        readOnly
        value={link}
        aria-label={label}
        onFocus={(event) => event.target.select()}
      />
      <button type="button" className="btn btn--primary btn--sm" onClick={() => void copy()}>
        {copied ? "کپی شد" : "کپی"}
      </button>
    </div>
  );
}
