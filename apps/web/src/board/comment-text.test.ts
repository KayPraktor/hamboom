import { describe, expect, it } from "vitest";

import {
  bodyParts,
  insertMention,
  labelPeople,
  mentionQuery,
  suggestPeople,
  toBody,
  toDraft,
} from "./comment-text.ts";

const MARYAM = { id: "aaaaaaaa-0000-4000-8000-000000000001", displayName: "مریم رضایی" };
const ALI = { id: "aaaaaaaa-0000-4000-8000-000000000002", displayName: "علی" };
const ALIREZA = { id: "aaaaaaaa-0000-4000-8000-000000000003", displayName: "علیرضا" };
const people = labelPeople([MARYAM, ALI, ALIREZA]);

describe("bodyParts — متنِ ذخیره‌شده روی صفحه", () => {
  it("★ شناسه‌ی منشن هرگز دیده نمی‌شود؛ نام به‌جایش می‌نشیند", () => {
    expect(bodyParts(`سلام <@${MARYAM.id}>، ببین`, [MARYAM])).toEqual([
      { text: "سلام ", mentioned: false },
      { text: "@مریم رضایی", mentioned: true },
      { text: "، ببین", mentioned: false },
    ]);
  });

  it("شناسه‌ی حرف‌بزرگ همان آدم است، و شناسه‌ی بی‌نام یک متنِ خوانا می‌گیرد", () => {
    expect(bodyParts(`<@${ALI.id.toUpperCase()}>`, [ALI])).toEqual([
      { text: "@علی", mentioned: true },
    ]);
    expect(bodyParts(`<@${ALI.id}>`, [])).toEqual([{ text: "@کاربر", mentioned: true }]);
  });

  it("متنِ بی‌منشن یک تکه است و نشانه‌های HTML در آن فقط متن‌اند", () => {
    expect(bodyParts("<b>سلام</b> <@علی>", [ALI])).toEqual([
      { text: "<b>سلام</b> <@علی>", mentioned: false },
    ]);
  });
});

describe("toBody / toDraft — نامِ داخلِ جعبه‌ی نوشتن و شناسه‌ی داخلِ پیام", () => {
  it("رفت و برگشت بدونِ تغییر", () => {
    const draft = "سلام @مریم رضایی و @علی!\nخط دوم";
    const body = `سلام <@${MARYAM.id}> و <@${ALI.id}>!\nخط دوم`;
    expect(toBody(draft, people)).toBe(body);
    expect(toDraft(body, people)).toBe(draft);
  });

  it("★ نامی که اولِ نامِ دیگری است آن را خراب نمی‌کند", () => {
    expect(toBody("@علیرضا و @علی", people)).toBe(`<@${ALIREZA.id}> و <@${ALI.id}>`);
    // «علیزاده» کسی از این فهرست نیست؛ نباید منشنِ «علی» با دنباله‌ی «زاده» شود.
    expect(toBody("@علیزاده", people)).toBe("@علیزاده");
    expect(toBody("@علی‌جان", people)).toBe("@علی‌جان");
  });

  it("نشانیِ ایمیل منشن نیست", () => {
    const latin = labelPeople([{ id: ALI.id, displayName: "example" }]);
    expect(toBody("a@example", latin)).toBe("a@example");
  });

  it("نامی که نویسه‌ی ویژه دارد هم کار می‌کند", () => {
    const odd = labelPeople([{ id: ALI.id, displayName: "علی (طراح) +$&" }]);
    expect(toBody("@علی (طراح) +$& ببین", odd)).toBe(`<@${ALI.id}> ببین`);
  });

  it("★ دو نفر با یک نام: برچسب‌ها جدا می‌شوند و هر کدام به خودش می‌رسد", () => {
    const twin = { id: "aaaaaaaa-0000-4000-8000-000000000009", displayName: "علی" };
    const twins = labelPeople([ALI, twin, ALI]);
    expect(twins.map((p) => p.label)).toEqual(["علی", "علی (۲)"]);
    expect(toBody("@علی (۲) و @علی", twins)).toBe(`<@${twin.id}> و <@${ALI.id}>`);
  });

  it("فهرستِ خالی چیزی را عوض نمی‌کند", () => {
    expect(toBody("@علی", [])).toBe("@علی");
  });
});

describe("mentionQuery — کاربر دارد نامِ کسی را می‌نویسد؟", () => {
  it("از آخرین @ تا مکان‌نما", () => {
    expect(mentionQuery("سلام @مر", 8)).toEqual({ start: 5, query: "مر" });
    expect(mentionQuery("سلام @", 6)).toEqual({ start: 5, query: "" });
    expect(mentionQuery("سلام @مریم بعد", 7)).toEqual({ start: 5, query: "م" });
  });

  it("نه وسطِ کلمه (ایمیل)، نه بعد از رفتن به خطِ بعد، نه بدونِ @", () => {
    expect(mentionQuery("a@b", 3)).toBeNull();
    expect(mentionQuery("@مریم\nسلام", 9)).toBeNull();
    expect(mentionQuery("سلام", 4)).toBeNull();
  });
});

describe("suggestPeople", () => {
  it("اولِ نام یا اولِ نامِ خانوادگی، با هر دو جور «ی» و «ک»", () => {
    expect(suggestPeople(people, "").map((p) => p.id)).toEqual([MARYAM.id, ALI.id, ALIREZA.id]);
    expect(suggestPeople(people, "رضا").map((p) => p.id)).toEqual([MARYAM.id]);
    expect(suggestPeople(people, "علي").map((p) => p.id)).toEqual([ALI.id, ALIREZA.id]);
  });

  it("★ نامی که کامل نوشته و رد شده دیگر پیشنهاد نمی‌شود", () => {
    expect(suggestPeople(people, "مریم رضایی ")).toEqual([]);
  });
});

describe("insertMention", () => {
  it("جای همان تکه می‌نشیند و مکان‌نما بعدش می‌رود", () => {
    const text = "سلام @مر، ببین";
    const next = insertMention(text, { start: 5, query: "مر" }, people[0]!);
    expect(next.text).toBe("سلام @مریم رضایی ، ببین");
    expect(next.text.slice(0, next.caret)).toBe("سلام @مریم رضایی ");
  });
});
