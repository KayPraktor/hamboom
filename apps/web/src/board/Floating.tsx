import { type ComponentProps, useLayoutEffect, useRef } from "react";

import type { Place, Size } from "./place-box.ts";

export interface FloatingProps extends ComponentProps<"div"> {
  /** جای جعبه از روی اندازه‌ی خودش؛ `null` یعنی فعلاً دیده نشود. */
  place: (size: Size, box: HTMLDivElement) => Place | null;
}

/**
 * جعبه‌ی شناورِ روی بوم. باید داخلِ `.board-floats` باشد: آن لایه چپ‌به‌راست است، چون جای جعبه از مختصاتِ بوم می‌آید و آینه نمی‌شود (استثنای P6).
 */
export function Floating({ place, className, ...rest }: FloatingProps) {
  const ref = useRef<HTMLDivElement>(null);
  // بدونِ وابستگی: اندازه‌ی جعبه با هر رندر ممکن است عوض شده باشد.
  useLayoutEffect(() => {
    const box = ref.current!;
    const at = place({ width: box.offsetWidth, height: box.offsetHeight }, box);
    box.style.visibility = at ? "" : "hidden";
    if (at) box.style.transform = `translate(${at.left}px, ${at.top}px)`;
  });
  return <div ref={ref} className={`board-float ${className ?? ""}`} {...rest} />;
}
