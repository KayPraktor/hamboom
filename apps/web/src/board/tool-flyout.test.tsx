import type { ToolId } from "@hamboom/canvas-core";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { toolFlyout, type ToolFlyoutOptions } from "./tool-flyout.tsx";

// خودِ پکیج موتور را هم بار می‌کند که در jsdom بالا نمی‌آید؛ این‌ها همان رنگ‌ها و آیکون‌های واقعیِ نوارند.
vi.mock("@hamboom/canvas-core", async () => ({
  ...(await import("../../../../packages/canvas-core/src/theme/sticky-palette.ts")),
  ...(await import("../../../../packages/canvas-core/src/elements/polygon.ts")),
  ...(await import("../../../../packages/canvas-core/src/ui/toolbar-icons.tsx")),
}));

function show(activeTool: ToolId, options: Partial<ToolFlyoutOptions> = {}) {
  const picked = {
    onPickSticky: vi.fn(),
    onPickShape: vi.fn(),
    onPickConnector: vi.fn(),
    onPickPen: vi.fn(),
    onSelectTool: vi.fn(),
  };
  render(
    toolFlyout({
      activeTool,
      stickyColor: "yellow",
      shapeKind: "rectangle",
      connectorKind: "arrow",
      pen: { color: "#1e1e1e", width: 2 },
      ...picked,
      ...options,
    }),
  );
  return picked;
}
const pressed = () =>
  screen
    .getAllByRole("button")
    .filter((button) => button.getAttribute("aria-pressed") === "true")
    .map((button) => button.getAttribute("aria-label"));

describe("انتخابگرِ کنارِ نوار ابزار", () => {
  it.each(["select", "text", "frame", "comment", "hand", "image", "laser"] as const)(
    "%s انتخابگری ندارد",
    (tool) => {
      show(tool);
      expect(screen.queryAllByRole("button")).toEqual([]);
    },
  );

  it("استیکی: دوازده رنگ، و رنگِ بعدی علامت دارد", async () => {
    const { onPickSticky } = show("sticky", { stickyColor: "pink" });
    expect(screen.getAllByRole("button")).toHaveLength(12);
    expect(pressed()).toEqual(["صورتی"]);
    await userEvent.click(screen.getByRole("button", { name: "سبز" }));
    expect(onPickSticky).toHaveBeenCalledWith("green");
  });

  it.each([
    ["shape", { shapeKind: "ellipse" }, "بیضی"],
    ["shape", { shapeKind: "star" }, "ستاره"],
    ["connector", { connectorKind: "line" }, "خط"],
  ] as const)(
    "★ %s: شکل‌ها و خط‌ها با هم‌اند و فقط آن که روشن است علامت دارد",
    (tool, kind, name) => {
      show(tool, kind);
      expect(screen.getAllByRole("button").map((button) => button.ariaLabel)).toEqual([
        "مستطیل",
        "مستطیلِ گوشه‌تیز",
        "بیضی",
        "لوزی",
        "مثلث",
        "متوازی‌الاضلاع",
        "شش‌ضلعی",
        "ستاره",
        "پیکان",
        "خط",
      ]);
      expect(pressed()).toEqual([name]);
    },
  );

  it("★ از کنارِ شکل می‌شود پیکان برداشت و برعکس", async () => {
    const { onPickShape, onPickConnector } = show("shape");
    await userEvent.click(screen.getByRole("button", { name: "پیکان" }));
    expect(onPickConnector).toHaveBeenCalledWith("arrow");
    await userEvent.click(screen.getByRole("button", { name: "لوزی" }));
    expect(onPickShape).toHaveBeenCalledWith("diamond");
  });

  it.each([
    ["pen", ["قلم", "متوسط", "مشکی"]],
    ["eraser", ["پاک‌کن"]],
  ] as const)("★ %s: قلم و پاک‌کن کنارِ هم‌اند", async (tool, on) => {
    const { onSelectTool } = show(tool);
    expect(pressed()).toEqual(on);
    await userEvent.click(screen.getByRole("button", { name: "پاک‌کن" }));
    expect(onSelectTool).toHaveBeenCalledWith("eraser");
  });

  it("★ قلم سه ضخامت و دوازده رنگ دارد و هر کدام فقط همان را عوض می‌کند", async () => {
    const { onPickPen } = show("pen", { pen: { color: "#1971c2", width: 4 } });
    expect(pressed()).toEqual(["قلم", "کلفت", "آبی"]);
    const inside = (name: string) =>
      within(screen.getByRole("group", { name })).getAllByRole("button");
    expect(inside("ضخامتِ قلم")).toHaveLength(3);
    expect(inside("رنگِ قلم")).toHaveLength(12);
    await userEvent.click(screen.getByRole("button", { name: "نازک" }));
    expect(onPickPen).toHaveBeenLastCalledWith({ color: "#1971c2", width: 1 });
    await userEvent.click(screen.getByRole("button", { name: "قرمز" }));
    expect(onPickPen).toHaveBeenLastCalledWith({ color: "#e03131", width: 4 });
  });
});
