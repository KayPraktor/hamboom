import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { Toolbar, type ToolbarProps } from "./Toolbar";
import type { ToolId } from "./toolbar-tools";

describe("Toolbar", () => {
  it("★ ۱۲ دکمه رندر می‌کند", () => {
    render(<Toolbar activeTool="select" onSelectTool={() => {}} />);
    expect(screen.getAllByRole("button")).toHaveLength(12);
  });

  it("★ ابزارِ فعال aria-pressed دارد، بقیه نه", () => {
    render(<Toolbar activeTool="pen" onSelectTool={() => {}} />);
    const pen = screen.getByLabelText("قلم");
    expect(pen).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("استیکی")).toHaveAttribute("aria-pressed", "false");
  });

  it("★ کلیک روی دکمه، onSelectTool را با شناسه‌ی درست صدا می‌زند", async () => {
    const onSelect = vi.fn();
    render(<Toolbar activeTool="select" onSelectTool={onSelect} />);
    await userEvent.click(screen.getByLabelText("فریم"));
    expect(onSelect).toHaveBeenCalledWith("frame");
  });

  it("tooltip شاملِ برچسبِ فارسی و میانبر است", () => {
    render(<Toolbar activeTool="select" onSelectTool={() => {}} />);
    expect(screen.getByLabelText("استیکی")).toHaveAttribute("title", "استیکی · N");
  });

  it("★ پیش‌فرض افقی است (سازگار با گذشته): پایین-وسط، بدونِ کلاسِ عمودی", () => {
    const { container } = render(<Toolbar activeTool="select" onSelectTool={() => {}} />);
    const bar = container.querySelector(".hb-toolbar");
    expect(bar).toHaveClass("hb-overlay--bottom-center");
    expect(bar).not.toHaveClass("hb-toolbar--vertical");
    expect(bar).toHaveAttribute("aria-orientation", "horizontal");
  });

  it("★ orientation=vertical: لبه‌ی inline-start + ستونی + aria عمودی (گام ۹٫۱)", () => {
    const { container } = render(
      <Toolbar activeTool="select" onSelectTool={() => {}} orientation="vertical" />,
    );
    const bar = container.querySelector(".hb-toolbar");
    expect(bar).toHaveClass("hb-toolbar--vertical");
    expect(bar).toHaveClass("hb-overlay--center-start");
    expect(bar).not.toHaveClass("hb-overlay--bottom-center");
    expect(bar).toHaveAttribute("aria-orientation", "vertical");
  });

  it("★ کامنت یک ابزارِ واقعی است، با میانبرِ K (تا M7 فاز ۶ «به‌زودی» بود)", async () => {
    const onSelect = vi.fn();
    render(<Toolbar activeTool="select" onSelectTool={onSelect} />);
    const comment = screen.getByLabelText("کامنت");
    expect(comment).toHaveAttribute("title", "کامنت · K");
    expect(comment).not.toHaveAttribute("aria-disabled");
    await userEvent.click(comment);
    expect(onSelect).toHaveBeenCalledWith("comment");
  });
});

/** نوارِ عمودی با ابزاری که واقعاً عوض می‌شود، مثلِ صفحه‌ی بورد. */
function Bar({
  initial = "select",
  onSelectTool,
  ...rest
}: { initial?: ToolId; onSelectTool?: (id: ToolId) => void } & Partial<ToolbarProps>) {
  const [tool, setTool] = useState<ToolId>(initial);
  return (
    <>
      <Toolbar
        orientation="vertical"
        {...rest}
        activeTool={tool}
        onSelectTool={(id) => {
          setTool(id);
          onSelectTool?.(id);
        }}
      />
      <button type="button">بیرون</button>
    </>
  );
}

const bar = () => screen.getByRole("toolbar", { name: "ابزارها" });
const names = (scope: HTMLElement) =>
  within(scope)
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-label"));

describe("Toolbar — نوارِ عمودیِ بورد", () => {
  it("★ هشت دکمه دارد؛ ابزارهای هم‌خانواده زیرِ یک دکمه‌اند", () => {
    render(<Bar />);
    expect(names(bar())).toEqual([
      "انتخاب",
      "استیکی",
      "متن",
      "شکل و خط",
      "قلم",
      "فریم",
      "کامنت",
      "بیشتر",
    ]);
  });

  it("★ کلیک روی یک دکمه ابزارِ اولِ همان خانواده را می‌گیرد", async () => {
    const onSelect = vi.fn();
    render(<Bar onSelectTool={onSelect} />);
    await userEvent.click(screen.getByRole("button", { name: "شکل و خط" }));
    await userEvent.click(screen.getByRole("button", { name: "قلم" }));
    expect(onSelect.mock.calls).toEqual([["shape"], ["pen"]]);
  });

  it.each([
    ["connector", "شکل و خط"],
    ["eraser", "قلم"],
    ["laser", "بیشتر"],
  ] as const)("★ وقتی %s روشن است، دکمه‌ی «%s» روشن دیده می‌شود", (tool, name) => {
    render(<Bar initial={tool} />);
    const pressed = screen
      .getAllByRole("button")
      .filter((button) => button.getAttribute("aria-pressed") === "true");
    expect(pressed.map((button) => button.getAttribute("aria-label"))).toEqual([name]);
  });

  it("دکمه‌ی روشن آیکونِ همان ابزار را نشان می‌دهد، نه آیکونِ خانواده", () => {
    const { unmount } = render(<Bar />);
    const idle = screen.getByRole("button", { name: "قلم" }).innerHTML;
    unmount();
    render(<Bar initial="eraser" />);
    expect(screen.getByRole("button", { name: "قلم" }).innerHTML).not.toBe(idle);
  });

  it("★ انتخابگرِ کناری همراهِ نوار است و وقتی «بیشتر» باز است کنار می‌رود", async () => {
    render(<Bar initial="sticky" flyout={<p>رنگ‌ها</p>} />);
    expect(within(bar()).getByText("رنگ‌ها")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "بیشتر" }));
    expect(screen.queryByText("رنگ‌ها")).toBeNull();
  });
});

describe("Toolbar — منوی «بیشتر»", () => {
  const more = () => screen.getByRole("button", { name: "بیشتر" });

  it("★ بسته است، با کلیک باز می‌شود و ابزاری را عوض نمی‌کند", async () => {
    const onSelect = vi.fn();
    render(<Bar onSelectTool={onSelect} />);
    expect(more()).toHaveAttribute("aria-haspopup", "menu");
    expect(more()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).toBeNull();

    await userEvent.click(more());
    expect(more()).toHaveAttribute("aria-expanded", "true");
    const items = within(screen.getByRole("menu", { name: "بیشتر" })).getAllByRole("menuitemradio");
    expect(items.map((item) => item.textContent)).toEqual(["دستH", "تصویرU", "لیزرL"]);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("★ انتخابِ یک ابزار منو را می‌بندد و فوکوس را به دکمه برمی‌گرداند (وگرنه Ctrl+Z ِ بورد گم می‌شود)", async () => {
    const onSelect = vi.fn();
    render(<Bar onSelectTool={onSelect} />);
    await userEvent.click(more());
    await userEvent.click(screen.getByRole("menuitemradio", { name: /لیزر/ }));
    expect(onSelect.mock.calls).toEqual([["laser"]]);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(more()).toHaveFocus();
  });

  it("ابزارِ روشن در منو علامت دارد", async () => {
    render(<Bar initial="hand" />);
    await userEvent.click(more());
    expect(screen.getByRole("menuitemradio", { checked: true })).toHaveTextContent("دست");
  });

  it("★ کلیکِ بیرون می‌بنددش", async () => {
    render(<Bar />);
    await userEvent.click(more());
    await userEvent.click(screen.getByRole("button", { name: "بیرون" }));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("button", { name: "بیرون" })).toHaveFocus();
  });

  it("★ عوض‌شدنِ ابزار از جای دیگر (کلیدِ میانبر) هم می‌بنددش", async () => {
    const { rerender } = render(
      <Toolbar orientation="vertical" activeTool="select" onSelectTool={() => {}} />,
    );
    await userEvent.click(more());
    rerender(<Toolbar orientation="vertical" activeTool="pen" onSelectTool={() => {}} />);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(more()).toHaveFocus();
  });

  it("★ با صفحه‌کلید: فوکوس داخلِ منو می‌رود، پیکان می‌چرخانَد، Escape فقط منو را می‌بندد", async () => {
    const reached = vi.fn();
    document.body.addEventListener("keydown", reached);
    render(<Bar />);
    more().focus();
    await userEvent.keyboard("{Enter}");
    reached.mockClear();
    const [hand, image, laser] = screen.getAllByRole("menuitemradio");
    expect(hand).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(image).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(laser).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(more()).toHaveFocus();
    // موتورِ بوم پیکان و Escape را خودش هم می‌فهمد: جابه‌جاییِ عنصر و رها‌کردنِ انتخاب.
    expect(reached).not.toHaveBeenCalled();
    document.body.removeEventListener("keydown", reached);
  });
});

describe("Toolbar — واگرد و ازنو", () => {
  const history = { canUndo: true, canRedo: false, onUndo: vi.fn(), onRedo: vi.fn() };

  it("بدونِ history نشان داده نمی‌شود", () => {
    render(<Bar />);
    expect(screen.queryByRole("button", { name: "واگرد" })).toBeNull();
  });

  it("★ واگرد کار می‌کند؛ ازنو تا چیزی برای برگرداندن نباشد خاموش است ولی فوکوس را رها نمی‌کند", async () => {
    render(<Bar history={history} />);
    const [undo, redo] = ["واگرد", "ازنو"].map((name) => screen.getByRole("button", { name }));
    await userEvent.click(undo!);
    expect(history.onUndo).toHaveBeenCalledOnce();

    expect(redo).toHaveAttribute("aria-disabled", "true");
    // `disabled`ِ واقعی فوکوس را به body می‌انداخت و Ctrl+Z ِ بعدی به بورد نمی‌رسید.
    expect(redo).not.toBeDisabled();
    await userEvent.click(redo!);
    expect(history.onRedo).not.toHaveBeenCalled();
    expect(redo).toHaveFocus();
  });
});

describe("Toolbar — راهنمای نام و کلید", () => {
  const tip = () => document.querySelector(".hb-toolbar__tip");

  it("★ با ماوس نام و کلید را نشان می‌دهد و با کلیک می‌رود", async () => {
    render(<Bar />);
    const sticky = screen.getByRole("button", { name: "استیکی" });
    expect(tip()).toBeNull();
    await userEvent.hover(sticky);
    expect(tip()).toHaveTextContent("استیکیN");
    await userEvent.click(sticky);
    expect(tip()).toBeNull();
  });

  it("برای صفحه‌خوان تکراری نیست", async () => {
    render(<Bar />);
    await userEvent.hover(screen.getByRole("button", { name: "متن" }));
    expect(tip()).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("button", { name: "متن" })).not.toHaveAttribute("title");
  });
});
