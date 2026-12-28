import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { SelectionLook } from "./selection-style.ts";
import { SelectionBar } from "./SelectionBar.tsx";

// خودِ پکیج موتور را هم بار می‌کند که در jsdom بالا نمی‌آید؛ این‌ها همان رنگ‌ها و اندازه‌های واقعی‌اند.
vi.mock("@hamboom/canvas-core", async () => ({
  ...(await import("../../../../packages/canvas-core/src/theme/sticky-palette.ts")),
  ...(await import("../../../../packages/canvas-core/src/theme/tokens.ts")),
}));

const shapeLook: SelectionLook = {
  locked: false,
  canGroup: false,
  fill: "transparent",
  line: { color: "#1e1e1e", width: 2, dash: "solid" },
  text: { size: 20, color: "#1e1e1e" },
};

function show(look: Partial<SelectionLook>) {
  const did = { onChange: vi.fn(), onUnlock: vi.fn(), onMore: vi.fn() };
  render(
    <SelectionBar
      look={{ locked: false, canGroup: false, ...look }}
      target={{ left: 100, top: 100, right: 200, bottom: 200 }}
      paneSize={() => ({ width: 1000, height: 600 })}
      insets={{ top: 0, right: 0, bottom: 0, left: 0 }}
      {...did}
    />,
  );
  return did;
}
const names = (role: string, inside: HTMLElement) =>
  within(inside)
    .getAllByRole(role)
    .map((button) => button.getAttribute("aria-label"));
const bar = () => screen.getByRole("toolbar", { name: "ظاهرِ انتخاب" });
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const pressed = (group: string) =>
  within(screen.getByRole("group", { name: group }))
    .getAllByRole("button", { pressed: true })
    .map((button) => button.getAttribute("aria-label"));

describe("نوارِ بالای چیزِ انتخاب‌شده", () => {
  it.each<[string, Partial<SelectionLook>, string[]]>([
    ["استیکی", { sticky: "pink", text: { size: 20 } }, ["رنگِ استیکی", "اندازه‌ی نوشته"]],
    ["شکل", shapeLook, ["رنگِ زمینه", "خط", "رنگِ نوشته", "اندازه‌ی نوشته"]],
    ["پیکان", { line: shapeLook.line! }, ["خط"]],
    ["تصویر", {}, []],
  ])("%s فقط دکمه‌های خودش را دارد", (_name, look, expected) => {
    show(look);
    expect(names("button", bar())).toEqual([...expected, "گزینه‌های بیشتر"]);
  });

  it("★ چیزِ قفل فقط یک دکمه دارد: باز کردنش", async () => {
    const { onUnlock } = show({ ...shapeLook, locked: true });
    expect(names("button", bar())).toEqual(["باز کردن قفل"]);
    await press("باز کردن قفل");
    expect(onUnlock).toHaveBeenCalledOnce();
  });

  it("استیکی: دوازده رنگ، رنگِ فعلی علامت دارد، و بعد از انتخاب باز می‌مانَد تا رنگِ دیگری هم امتحان شود", async () => {
    const { onChange } = show({ sticky: "pink" });
    await press("رنگِ استیکی");
    const colors = screen.getByRole("group", { name: "رنگِ استیکی" });
    expect(within(colors).getAllByRole("button")).toHaveLength(12);
    expect(pressed("رنگِ استیکی")).toEqual(["صورتی"]);
    await press("سبز");
    expect(onChange).toHaveBeenCalledWith({ kind: "sticky", palette: "green" });
    expect(colors).toBeInTheDocument();
  });

  it("زمینه: «بی‌رنگ» هم یک انتخاب است", async () => {
    const { onChange } = show(shapeLook);
    await press("رنگِ زمینه");
    expect(pressed("رنگِ زمینه")).toEqual(["بی‌رنگ"]);
    await press("زرد");
    expect(onChange).toHaveBeenCalledWith({ kind: "fill", color: "#FFF9B1" });
  });

  it("خط: رنگ، ضخامت و نوعش با هم", async () => {
    const { onChange } = show(shapeLook);
    await press("خط");
    expect([...pressed("رنگِ خط"), ...pressed("ضخامتِ خط"), ...pressed("نوعِ خط")]).toEqual([
      "مشکی",
      "متوسط",
      "ممتد",
    ]);
    await press("کلفت");
    await press("خط‌چین");
    await press("آبی");
    expect(onChange.mock.calls.map(([{ patch }]) => patch)).toEqual([
      { strokeWidth: 4 },
      { strokeStyle: "dashed" },
      { strokeColor: "#1971c2" },
    ]);
  });

  it("قلم نوعِ خط ندارد", async () => {
    show({ line: { color: "#1e1e1e", width: 2 } });
    await press("خط");
    expect(screen.queryByRole("group", { name: "نوعِ خط" })).toBeNull();
  });

  it("اندازه با عددِ فارسی، روی خودِ دکمه هم؛ و اندازه‌های ناهمسان عدد ندارد", async () => {
    const { onChange } = show(shapeLook);
    expect(screen.getByRole("button", { name: "اندازه‌ی نوشته" })).toHaveTextContent("۲۰");
    await press("اندازه‌ی نوشته");
    expect(pressed("اندازه‌ی نوشته")).toEqual(["۲۰"]);
    await press("۲۸");
    expect(onChange).toHaveBeenCalledWith({ kind: "textSize", size: 28 });
  });

  it("اندازه‌های ناهمسان: هیچ عددی جا زده نمی‌شود", async () => {
    show({ text: { size: null } });
    expect(screen.getByRole("button", { name: "اندازه‌ی نوشته" })).not.toHaveTextContent(/[۰-۹]/);
    await press("اندازه‌ی نوشته");
    expect(screen.queryAllByRole("button", { pressed: true })).toEqual([]);
  });

  it("هر بار یک انتخابگر باز است؛ همان دکمه، کلیکِ بیرون و Esc آن را می‌بندند", async () => {
    show(shapeLook);
    const open = () =>
      screen.queryAllByRole("group").map((group) => group.getAttribute("aria-label"));
    await press("رنگِ زمینه");
    await press("رنگِ نوشته");
    expect(open()).toEqual(["رنگِ نوشته"]);
    await press("رنگِ نوشته");
    expect(open()).toEqual([]);

    await press("رنگِ زمینه");
    fireEvent.pointerDown(document.body);
    expect(open()).toEqual([]);

    await press("رنگِ زمینه");
    const engine = vi.fn();
    document.body.addEventListener("keydown", engine);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(open()).toEqual([]);
    // موتور با همین کلید انتخاب را رها می‌کند؛ یک Esc فقط یک چیز را می‌بندد.
    expect(engine).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(engine).toHaveBeenCalledOnce();
    document.body.removeEventListener("keydown", engine);
  });

  it("★ کلیک روی نوار فوکوس را از بوم نمی‌گیرد؛ وگرنه Delete و Ctrl+Z ِ بعدی به بوم نمی‌رسد", async () => {
    show(shapeLook);
    const canvas = document.createElement("button");
    document.body.append(canvas);
    canvas.focus();
    await press("رنگِ زمینه");
    await press("زرد");
    expect(canvas).toHaveFocus();
    canvas.remove();
  });

  it("«بیشتر» جای خودش را می‌گوید تا منو همان‌جا باز شود", async () => {
    const { onMore } = show(shapeLook);
    await press("رنگِ زمینه");
    await press("گزینه‌های بیشتر");
    expect(onMore).toHaveBeenCalledWith({ x: expect.any(Number), y: expect.any(Number) });
    expect(screen.queryByRole("group")).toBeNull();
  });
});
