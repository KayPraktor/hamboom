import type { HbStickyColor, TemplateCategory } from "@hamboom/shared-types";

import { accent, LINE, MUTED, soft, tint, WHITE, type Placed, type Sheet } from "./sheet";

/**
 * ده قالبِ فارسیِ هم‌بوم — M7 گامِ ۴٫۵. فهرست با تاییدِ مالک (۱۴۰۵/۱۰/۰۳)؛ ترتیبِ این آرایه ترتیبِ گالری است.
 *
 * بعد از هر تغییر: `pnpm templates:build` (JSON و تصویرِ گالری را می‌سازد) و بعد `pnpm templates:publish`.
 * ★ چیدمان از راست به چپ خوانده می‌شود: ستونِ اول سمتِ راست است. مختصاتِ خودِ بوم آینه نمی‌شود.
 */
export interface TemplateDefinition {
  slug: string;
  title: string;
  description: string;
  category: TemplateCategory;
  draw(sheet: Sheet): void;
}

/** ستونِ `i` از راست، در `count` ستونِ مساوی. */
function column(i: number, count: number, width: number, gap = 20) {
  const w = (width - gap * (count - 1)) / count;
  return { x: width - w - i * (w + gap), width: w, right: width - i * (w + gap) };
}

const TOP = 140;

const businessModel: TemplateDefinition = {
  slug: "business-model-canvas",
  title: "بوم کسب‌وکار",
  description: "نُه بخشِ اصلیِ یک کسب‌وکار در یک نگاه، از مشتری و ارزش تا هزینه و درآمد.",
  category: "strategy",
  draw(s) {
    const W = 1700;
    s.heading(
      W,
      "بوم کسب‌وکار",
      "هر بخش را با چند یادداشت کوتاه پر کنید؛ از مشتری و ارزش پیشنهادی شروع کنید.",
    );
    const cell = (
      x: number,
      y: number,
      width: number,
      height: number,
      color: HbStickyColor,
      title: string,
      question: string,
    ) => {
      s.box({ x, y, width, height, fill: soft(color), stroke: accent(color) });
      s.text({ right: x + width - 18, y: y + 14, text: title, size: 20, color: accent(color) });
      s.text({
        right: x + width - 18,
        y: y + 52,
        text: question,
        color: MUTED,
        width: width - 36,
      });
    };
    const w = W / 5;
    const at = (i: number) => W - w * (i + 1);
    const [full, half, foot] = [600, 300, 260];
    cell(at(0), TOP, w, full, "violet", "شرکای کلیدی", "چه کسانی کمک می‌کنند که کار پیش برود؟");
    cell(at(1), TOP, w, half, "blue", "فعالیت‌های کلیدی", "هر روز باید چه کاری را خوب انجام دهیم؟");
    cell(at(1), TOP + half, w, half, "blue", "منابع کلیدی", "بدون چه چیزی نمی‌توانیم کار کنیم؟");
    cell(at(2), TOP, w, full, "red", "ارزش پیشنهادی", "کدام مشکل مشتری را حل می‌کنیم؟ چرا ما؟");
    cell(at(3), TOP, w, half, "green", "ارتباط با مشتری", "مشتری از ما چه نوع همراهی انتظار دارد؟");
    cell(
      at(3),
      TOP + half,
      w,
      half,
      "green",
      "کانال‌ها",
      "مشتری از کجا ما را پیدا می‌کند و می‌خرد؟",
    );
    cell(at(4), TOP, w, full, "orange", "بخش‌های مشتری", "برای چه کسانی ارزش می‌سازیم؟");
    cell(W / 2, TOP + full, W / 2, foot, "gray", "ساختار هزینه", "بیشترین هزینه‌ها کجا هستند؟");
    cell(
      0,
      TOP + full,
      W / 2,
      foot,
      "yellow",
      "جریان‌های درآمد",
      "مشتری برای چه چیزی و چطور پول می‌دهد؟",
    );
  },
};

const swot: TemplateDefinition = {
  slug: "swot",
  title: "تحلیل SWOT",
  description: "قوت‌ها، ضعف‌ها، فرصت‌ها و تهدیدها را کنارِ هم ببینید و تصمیم بگیرید.",
  category: "strategy",
  draw(s) {
    const W = 1300;
    s.heading(W, "تحلیل SWOT", "ردیف بالا درون سازمان است و ردیف پایین بیرون از آن.");
    const cells: [string, string, HbStickyColor, string][] = [
      ["قوت‌ها", "در چه کاری از بقیه بهتر هستیم؟", "green", "تیم باتجربه"],
      ["ضعف‌ها", "کجا کم می‌آوریم؟", "red", "بودجه‌ی محدود"],
      ["فرصت‌ها", "کدام تغییر بیرونی به نفع ماست؟", "blue", "تقاضای رو به رشد"],
      ["تهدیدها", "چه چیزی می‌تواند به ما ضربه بزند؟", "orange", "رقیب تازه‌وارد"],
    ];
    cells.forEach(([title, question, color, example], i) => {
      const c = column(i % 2, 2, W);
      const y = TOP + Math.floor(i / 2) * 420;
      s.box({ x: c.x, y, width: c.width, height: 400, fill: soft(color), stroke: accent(color) });
      s.text({ right: c.right - 24, y: y + 18, text: title, size: 28, color: accent(color) });
      s.text({ right: c.right - 24, y: y + 70, text: question, color: MUTED });
      s.sticky(c.right - 24 - 180, y + 130, example, color);
      s.sticky(c.right - 24 - 380, y + 130, "…", color);
    });
  },
};

const kanban: TemplateDefinition = {
  slug: "kanban",
  title: "تخته‌ی کانبان",
  description: "کارها را از «ایده» تا «انجام شد» جابه‌جا کنید و ببینید چه چیزی گیر کرده است.",
  category: "planning",
  draw(s) {
    const W = 1500;
    s.heading(W, "تخته‌ی کانبان", "هر کارت یک کار است؛ وقتی جلو رفت، آن را به ستون بعد بکشید.");
    const columns: [string, HbStickyColor, string[]][] = [
      ["ایده‌ها", "gray", ["نظرسنجی از مشتری‌ها", "صفحه‌ی معرفی تازه", "تخفیف پایان فصل"]],
      ["در صف انجام", "blue", ["نوشتن متن ایمیل", "طراحی بنر"]],
      ["در حال انجام", "orange", ["اصلاح فرم ثبت‌نام"]],
      ["انجام شد", "green", ["تعیین هدف ماه", "انتخاب ابزار"]],
    ];
    columns.forEach(([title, color, cards], i) => {
      const c = column(i, 4, W);
      s.box({ x: c.x, y: TOP, width: c.width, height: 720, fill: soft(color), stroke: LINE });
      s.box({
        x: c.x + 16,
        y: TOP + 16,
        width: c.width - 32,
        height: 56,
        text: title,
        fill: tint(color),
        stroke: tint(color),
      });
      cards.forEach((card, j) => {
        s.box({
          x: c.x + 16,
          y: TOP + 92 + j * 116,
          width: c.width - 32,
          height: 100,
          text: card,
          size: 16,
        });
      });
    });
  },
};

const mindMap: TemplateDefinition = {
  slug: "mind-map",
  title: "نقشه‌ی ذهنی",
  description: "یک موضوع را در مرکز بگذارید و فکرها را شاخه‌به‌شاخه باز کنید.",
  category: "mindmap",
  draw(s) {
    const W = 1520;
    s.heading(
      W,
      "نقشه‌ی ذهنی",
      "موضوع اصلی را وسط بنویسید و هر شاخه را با یک کلمه‌ی کوتاه ادامه دهید.",
    );
    const middle = TOP + 370;
    // مستطیلِ گرد و نه بیضی: خطِ مورب به گوشه‌ی کادرِ بیضی می‌رسد و با خودِ بیضی فاصله می‌اندازد.
    const center = s.box({
      x: W / 2 - 150,
      y: middle - 60,
      width: 300,
      height: 120,
      text: "موضوع اصلی",
      size: 28,
      fill: tint("yellow"),
      stroke: accent("yellow"),
    });
    const branches: [string, HbStickyColor, [string, string]][] = [
      ["هدف‌ها", "blue", ["کوتاه‌مدت", "بلندمدت"]],
      ["آدم‌ها", "green", ["تیم", "مشتری"]],
      ["منابع", "orange", ["زمان", "بودجه"]],
      ["ایده‌ها", "violet", ["ساده", "جسورانه"]],
      ["چالش‌ها", "red", ["امروز", "آینده"]],
      ["قدم بعد", "mint", ["این هفته", "این ماه"]],
    ];
    branches.forEach(([title, color, leaves], i) => {
      const onRight = i < 3;
      const y = middle + ((i % 3) - 1) * 260;
      const branch = s.box({
        x: onRight ? W / 2 + 270 : W / 2 - 270 - 200,
        y: y - 38,
        width: 200,
        height: 76,
        text: title,
        fill: tint(color),
        stroke: accent(color),
      });
      s.connect(center, branch, { arrow: false, color: accent(color) });
      leaves.forEach((leaf, j) => {
        const node = s.box({
          x: onRight ? W - 160 : 0,
          y: y - 66 + j * 76,
          width: 160,
          height: 56,
          text: leaf,
          size: 16,
          fill: soft(color),
          stroke: accent(color),
        });
        s.connect(branch, node, { arrow: false, color: accent(color) });
      });
    });
  },
};

const retrospective: TemplateDefinition = {
  slug: "retrospective",
  title: "گذشته‌نگری تیم",
  description: "بعد از هر دوره‌ی کاری: چه چیزی خوب بود، چه چیزی نه، و قدمِ بعدی چیست.",
  category: "retrospective",
  draw(s) {
    const W = 1440;
    s.heading(
      W,
      "گذشته‌نگری تیم",
      "ده دقیقه هر کس برای خودش بنویسد، بعد با هم بخوانید و یک اقدام انتخاب کنید.",
    );
    const columns: [string, string, HbStickyColor, string[]][] = [
      ["خوب پیش رفت", "چه چیزی را ادامه بدهیم؟", "green", ["جلسه‌های کوتاه", "کمک به هم"]],
      ["بهتر می‌شد", "کجا وقت یا انرژی هدر رفت؟", "red", ["تغییر دیرهنگام", "کارهای نیمه‌تمام"]],
      ["اقدام بعدی", "چه کاری، با چه کسی، تا کی؟", "blue", ["یک مسئول برای هر کار"]],
    ];
    columns.forEach(([title, question, color, notes], i) => {
      const c = column(i, 3, W);
      s.box({ x: c.x, y: TOP, width: c.width, height: 700, fill: soft(color), stroke: LINE });
      s.text({ right: c.right - 24, y: TOP + 18, text: title, size: 28, color: accent(color) });
      s.text({ right: c.right - 24, y: TOP + 70, text: question, color: MUTED });
      notes.forEach((note, j) => s.sticky(c.right - 24 - 180 - j * 200, TOP + 130, note, color));
    });
  },
};

const journey: TemplateDefinition = {
  slug: "customer-journey",
  title: "نقشه‌ی سفر مشتری",
  description: "تجربه‌ی مشتری را از اولین آشنایی تا وفاداری، قدم‌به‌قدم دنبال کنید.",
  category: "ux_research",
  draw(s) {
    const W = 1700;
    s.heading(
      W,
      "نقشه‌ی سفر مشتری",
      "یک مشتری واقعی را در نظر بگیرید و هر خانه را از نگاه او پر کنید.",
    );
    const stages = ["آشنایی", "بررسی", "خرید", "استفاده", "وفاداری"];
    const rows: [string, HbStickyColor, string[]][] = [
      [
        "کار مشتری",
        "blue",
        ["تبلیغ را می‌بیند", "مقایسه می‌کند", "سفارش می‌دهد", "شروع می‌کند", "معرفی می‌کند"],
      ],
      [
        "نقطه‌ی تماس",
        "violet",
        ["شبکه‌ی اجتماعی", "وب‌سایت", "صفحه‌ی پرداخت", "پشتیبانی", "پیامک"],
      ],
      ["احساس", "yellow", ["کنجکاو", "مردد", "نگران", "راضی", "خوشحال"]],
      ["دردسر", "red", ["", "", "", "", ""]],
      ["فرصت ما", "green", ["", "", "", "", ""]],
    ];
    const [label, gap, h] = [200, 12, 120];
    const w = (W - label - gap * 5) / 5;
    const x = (i: number) => W - label - (i + 1) * (w + gap);
    stages.forEach((stage, i) => {
      s.box({
        x: x(i),
        y: TOP,
        width: w,
        height: 64,
        text: stage,
        fill: tint("gray"),
        stroke: tint("gray"),
      });
    });
    rows.forEach(([title, color, cells], r) => {
      const y = TOP + 64 + gap + r * (h + gap);
      s.box({
        x: W - label,
        y,
        width: label,
        height: h,
        text: title,
        fill: tint(color),
        stroke: tint(color),
      });
      cells.forEach((cell, i) => {
        s.box({
          x: x(i),
          y,
          width: w,
          height: h,
          size: 16,
          fill: soft(color),
          ...(cell === "" ? {} : { text: cell }),
        });
      });
    });
  },
};

const brainstorm: TemplateDefinition = {
  slug: "brainstorm",
  title: "طوفان فکری",
  description: "اول ایده‌ی زیاد، بعد دسته‌بندی، بعد انتخاب؛ با چهار قاعده‌ی ساده.",
  category: "brainstorm",
  draw(s) {
    const W = 1500;
    s.heading(W, "طوفان فکری", "پنج دقیقه فقط بنویسید؛ قضاوت برای بعد است.");
    s.box({
      x: 420,
      y: TOP,
      width: W - 420,
      height: 110,
      text: "سؤال ما: چطور می‌توانیم …؟",
      size: 28,
      fill: tint("yellow"),
      stroke: accent("yellow"),
    });
    s.box({ x: 0, y: TOP, width: 390, height: 760, fill: soft("gray") });
    s.text({ right: 366, y: TOP + 20, text: "قاعده‌ها", size: 28 });
    [
      "نقد ممنوع است",
      "تعداد مهم‌تر از کیفیت",
      "روی ایده‌ی هم بسازید",
      "ایده‌ی عجیب آزاد است",
    ].forEach((rule, i) =>
      s.box({ x: 24, y: TOP + 90 + i * 100, width: 342, height: 80, text: rule, size: 16 }),
    );
    const groups: [string, HbStickyColor, string[]][] = [
      ["زود به نتیجه می‌رسد", "green", ["ایده‌ی ۱", "ایده‌ی ۲"]],
      ["جسورانه", "pink", ["ایده‌ی ۳", "ایده‌ی ۴"]],
      ["نیاز به بررسی", "blue", ["ایده‌ی ۵"]],
    ];
    groups.forEach(([title, color, ideas], i) => {
      const c = column(i, 3, W - 420);
      const right = c.right + 420;
      const y = TOP + 130;
      s.box({
        x: right - c.width,
        y,
        width: c.width,
        height: 630,
        fill: soft(color),
        stroke: LINE,
      });
      s.text({ right: right - 24, y: y + 18, text: title, size: 20, color: accent(color) });
      ideas.forEach((idea, j) => s.sticky(right - c.width / 2 - 90, y + 76 + j * 200, idea, color));
    });
  },
};

const weekly: TemplateDefinition = {
  slug: "weekly-plan",
  title: "برنامه‌ی هفتگی",
  description: "هفته را از شنبه تا جمعه بچینید و سه اولویتِ اصلی را جلوی چشم نگه دارید.",
  category: "planning",
  draw(s) {
    const W = 1760;
    s.heading(
      W,
      "برنامه‌ی هفتگی",
      "اول سه اولویت هفته را بنویسید، بعد کارها را بین روزها پخش کنید.",
    );
    const side = 300;
    s.box({
      x: W - side,
      y: TOP,
      width: side,
      height: 740,
      fill: soft("yellow"),
      stroke: accent("yellow"),
    });
    s.text({
      right: W - 24,
      y: TOP + 20,
      text: "سه اولویت هفته",
      size: 20,
      color: accent("yellow"),
    });
    ["۱. …", "۲. …", "۳. …"].forEach((item, i) =>
      s.box({ x: W - side + 24, y: TOP + 76 + i * 104, width: side - 48, height: 88, text: item }),
    );
    s.text({ right: W - 24, y: TOP + 408, text: "یادداشت", size: 20, color: accent("yellow") });
    const days = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
    const tasks: Partial<Record<string, string>> = {
      شنبه: "مرور برنامه‌ی هفته",
      سه‌شنبه: "جلسه‌ی تیم",
      پنجشنبه: "جمع‌بندی هفته",
    };
    days.forEach((day, i) => {
      const c = column(i, 7, W - side - 20, 12);
      const color = day === "جمعه" ? "red" : "blue";
      s.box({
        x: c.x,
        y: TOP,
        width: c.width,
        height: 60,
        text: day,
        fill: tint(color),
        stroke: tint(color),
      });
      s.box({ x: c.x, y: TOP + 72, width: c.width, height: 668, fill: soft("gray") });
      const task = tasks[day];
      if (task !== undefined) {
        s.box({
          x: c.x + 12,
          y: TOP + 88,
          width: c.width - 24,
          height: 100,
          text: task,
          size: 16,
          fill: WHITE,
        });
      }
    });
  },
};

const flowchart: TemplateDefinition = {
  slug: "flowchart",
  title: "فلوچارت",
  description: "یک فرایند را از شروع تا پایان بکشید، با نقطه‌های تصمیم و مسیرِ برگشت.",
  category: "flowchart",
  draw(s) {
    const W = 1100;
    s.heading(W, "فلوچارت", "بیضی شروع و پایان است، مستطیل یک کار و لوزی یک تصمیم.");
    const cx = 700;
    const step = (
      y: number,
      text: string,
      shape: "rectangle" | "ellipse" | "diamond",
      color: HbStickyColor,
      x = cx,
    ): Placed => {
      const [width, height] = shape === "diamond" ? [280, 180] : [260, 90];
      return s.box({
        x: x - width / 2,
        y,
        width,
        height,
        shape,
        text,
        fill: tint(color),
        stroke: accent(color),
      });
    };
    const start = step(TOP, "شروع", "ellipse", "green");
    const receive = step(TOP + 160, "دریافت درخواست", "rectangle", "blue");
    const complete = step(TOP + 320, "کامل است؟", "diamond", "yellow");
    const review = step(TOP + 570, "بررسی و انجام", "rectangle", "blue");
    const end = step(TOP + 730, "پایان", "ellipse", "red");
    const ask = step(TOP + 365, "درخواست اطلاعات بیشتر", "rectangle", "orange", 200);
    s.connect(start, receive);
    s.connect(receive, complete);
    s.connect(complete, review);
    s.connect(review, end);
    s.connect(complete, ask);
    s.connect(ask, receive);
    s.text({ right: cx - 14, y: TOP + 515, text: "بله", color: MUTED });
    s.text({ right: cx - 180, y: TOP + 376, text: "نه", color: MUTED });
  },
};

const okr: TemplateDefinition = {
  slug: "okr",
  title: "هدف‌گذاری OKR",
  description: "سه هدفِ فصل و نتیجه‌های کلیدیِ قابلِ اندازه‌گیری‌شان، با مسئول و پیشرفت.",
  category: "planning",
  draw(s) {
    const W = 1500;
    s.heading(W, "هدف‌گذاری OKR", "هدف باید انگیزه بدهد و نتیجه‌ی کلیدی باید عدد داشته باشد.");
    const heads: [string, number, number][] = [
      ["هدف", W - 380, 380],
      ["نتیجه‌ی کلیدی", 440, 660],
      ["مسئول", 220, 200],
      ["پیشرفت", 0, 200],
    ];
    for (const [title, x, width] of heads) {
      s.box({
        x,
        y: TOP,
        width,
        height: 56,
        text: title,
        fill: tint("gray"),
        stroke: tint("gray"),
      });
    }
    const goals: [string, HbStickyColor, string[]][] = [
      [
        "مشتری‌ها ما را به هم معرفی کنند",
        "blue",
        ["امتیاز رضایت از ۳۰ به ۵۰ برسد", "۲۰٪ خریدها با معرفی باشد"],
      ],
      [
        "محصول سریع و بی‌دردسر باشد",
        "green",
        ["صفحه زیر ۲ ثانیه باز شود", "خطای گزارش‌شده نصف شود"],
      ],
      ["هدف سوم را بنویسید", "violet", ["نتیجه‌ی کلیدی ۱", "نتیجه‌ی کلیدی ۲"]],
    ];
    goals.forEach(([goal, color, results], i) => {
      const y = TOP + 76 + i * 210;
      s.box({
        x: W - 380,
        y,
        width: 380,
        height: 190,
        text: goal,
        fill: tint(color),
        stroke: accent(color),
      });
      results.forEach((result, j) => {
        const row = { y: y + j * 100, height: 90, size: 16, fill: soft(color) };
        s.box({ x: 440, width: 660, text: result, ...row });
        s.box({ x: 220, width: 200, text: "نام مسئول", color: MUTED, ...row });
        s.box({ x: 0, width: 200, text: "۰٪", color: MUTED, ...row });
      });
    });
  },
};

export const TEMPLATES: readonly TemplateDefinition[] = [
  brainstorm,
  kanban,
  mindMap,
  flowchart,
  weekly,
  retrospective,
  swot,
  businessModel,
  journey,
  okr,
];
