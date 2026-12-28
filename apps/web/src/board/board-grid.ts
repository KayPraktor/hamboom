/**
 * خط‌های شبکه‌ی پس‌زمینه‌ی بورد؛ کشیدنش با [`BoardGrid`](./BoardGrid.tsx) است.
 *
 * چرا شبکه‌ی خودِ موتور (`gridModeEnabled`) نه: آن شبکه هر چیزی را هنگامِ کشیدن روی خانه‌های بیست‌تایی می‌پراند. این یکی فقط دیده
 * می‌شود تا جابه‌جایی و بزرگ‌نمایی حس شود، پس می‌تواند همیشه روشن باشد.
 */

/** فاصله‌ی خط‌ها در مختصاتِ بورد، وقتی بزرگ‌نمایی عادی است. */
const GAP = 20;
/** از هر چند خط یکی پررنگ‌تر است؛ شبکه هم با همین نسبت درشت و ریز می‌شود، پس خطِ پررنگ سرِ جایش می‌مانَد. */
const GROUP = 5;
/** نزدیک‌ترین فاصله‌ی دو خط روی صفحه (پیکسل). */
const CLOSEST = 10;

export interface GridStep {
  /** فاصله‌ی دو خط در مختصاتِ بورد. */
  gap: number;
  /** پررنگیِ خط‌های ریز، ۰ تا ۱: هرچه به هم نزدیک‌تر، کم‌رنگ‌تر. */
  faint: number;
}

export function gridStep(zoom: number): GridStep {
  let gap = GAP;
  while (gap * zoom < CLOSEST) gap *= GROUP;
  while (gap * zoom >= CLOSEST * GROUP) gap /= GROUP;
  return { gap, faint: Math.min(1, (gap * zoom) / CLOSEST - 1) };
}

export interface GridLine {
  /** جای خط از لبه‌ی بوم، در پیکسلِ خودِ صفحه‌نمایش. */
  at: number;
  strong: boolean;
}

/** خط‌های یک محور. `length` پیکسلِ CSS است و `ratio` همان `devicePixelRatio`. */
export function gridLines(axis: {
  scroll: number;
  zoom: number;
  length: number;
  ratio: number;
}): GridLine[] {
  const { scroll, zoom, length, ratio } = axis;
  const { gap } = gridStep(zoom);
  const lines: GridLine[] = [];
  // از شماره‌ی خط شمرده می‌شود، نه با جمعِ پشتِ هم؛ وگرنه خطا روی هم می‌ماند و خط از چیزهای بورد جا می‌افتد.
  for (let index = Math.ceil(-scroll / gap); ; index++) {
    const at = Math.round((index * gap + scroll) * zoom * ratio);
    if (at >= length * ratio) return lines;
    lines.push({ at, strong: index % GROUP === 0 });
  }
}

const STORAGE_KEY = "hb.board-grid";

/** آیا کاربر روی این دستگاه شبکه را می‌خواهد؛ تا خاموشش نکرده، بله. */
export function savedGrid(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true; // مرورگری که حافظه نمی‌دهد (پنجره‌ی خصوصیِ سخت‌گیر)
  }
}

export function rememberGrid(shown: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, shown ? "on" : "off");
  } catch {
    // یادش نمی‌ماند، ولی تا بستنِ صفحه همان است که کاربر خواسته.
  }
}
