import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { gridLines, gridStep } from "./board-grid.ts";

// روی زمینه‌ی سفید؛ آن‌قدر کم‌رنگ که با خطِ خودِ کاربر اشتباه نشود.
const FAINT = "#f1f1f3";
const STRONG = "#e4e5e9";

/**
 * زمینه‌ی سفیدِ بورد و شبکه‌ی رویش، زیرِ بومِ موتور (که با `transparent` پس‌زمینه نمی‌کشد).
 *
 * زمینه همیشه سفید است، حتی در حالتِ تاریک: رنگِ چیزهای بورد برای همه یکی است و برای زمینه‌ی سفید انتخاب شده.
 */
export function BoardGrid({
  viewport,
  shown,
}: {
  viewport: { scrollX: number; scrollY: number; zoom: number };
  shown: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const canvas = canvasRef.current!;
    const observer = new ResizeObserver(() =>
      setSize({ width: canvas.clientWidth, height: canvas.clientHeight }),
    );
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  // پیش از نشستنِ تصویر روی صفحه، تا هنگامِ جابه‌جایی از چیزهای بورد عقب نماند.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const ratio = window.devicePixelRatio;
    // اندازه‌ی تازه بوم را پاک هم می‌کند.
    canvas.width = Math.round(size.width * ratio);
    canvas.height = Math.round(size.height * ratio);
    if (!shown) return;

    const { scrollX, scrollY, zoom } = viewport;
    const columns = gridLines({ scroll: scrollX, zoom, length: size.width, ratio });
    const rows = gridLines({ scroll: scrollY, zoom, length: size.height, ratio });
    const thickness = Math.max(1, Math.floor(ratio));
    const draw = (strong: boolean) => {
      for (const line of columns) {
        if (line.strong === strong) context.fillRect(line.at, 0, thickness, canvas.height);
      }
      for (const line of rows) {
        if (line.strong === strong) context.fillRect(0, line.at, canvas.width, thickness);
      }
    };
    context.fillStyle = FAINT;
    context.globalAlpha = gridStep(zoom).faint;
    draw(false);
    context.fillStyle = STRONG;
    context.globalAlpha = 1;
    draw(true);
  }, [viewport, shown, size]);

  return <canvas ref={canvasRef} className="canvas-grid" aria-hidden="true" />;
}
