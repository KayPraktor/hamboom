import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { boardMenuItems } from "./board-menu-items.ts";
import { BoardContextMenu } from "./BoardContextMenu.tsx";

const items = boardMenuItems({
  on: "element",
  readOnly: false,
  locked: false,
  canGroup: false,
  canUngroup: false,
});

function show() {
  const did = { onPick: vi.fn(), onClose: vi.fn() };
  function Page() {
    const [open, setOpen] = useState(true);
    return (
      <>
        {open && (
          <BoardContextMenu
            items={items}
            at={{ x: 10, y: 10 }}
            paneSize={() => ({ width: 1000, height: 600 })}
            onPick={did.onPick}
            onClose={() => {
              did.onClose();
              setOpen(false);
            }}
          />
        )}
      </>
    );
  }
  render(<Page />);
  return did;
}
const focused = () => document.activeElement?.querySelector("span")?.textContent;

describe("منوی راست‌کلیک", () => {
  it("باز که شد فوکوس روی اولین گزینه است و با فلش می‌چرخد", async () => {
    show();
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.getAllByRole("menuitem")).toHaveLength(items.length);
    expect(focused()).toBe("کپی");
    await userEvent.keyboard("{ArrowDown}");
    expect(focused()).toBe("چسباندن");
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(focused()).toBe("حذف");
    await userEvent.keyboard("{Home}");
    expect(focused()).toBe("کپی");
  });

  it("★ گزینه اول منو را می‌بندد و بعد کارش را می‌کند", async () => {
    // کپی و چسباندن فوکوس را روی بوم می‌خواهند، و تا منو باز است فوکوس داخلِ آن است.
    const { onPick, onClose } = show();
    await userEvent.click(screen.getByRole("menuitem", { name: "تکثیر" }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith("duplicate");
    expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(onPick.mock.invocationCallOrder[0]!);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("Esc، Tab و کلیکِ بیرون می‌بندند و موتور آن کلید را نمی‌بیند", () => {
    const engine = vi.fn();
    document.body.addEventListener("keydown", engine);
    for (const close of [
      () => fireEvent.keyDown(document.activeElement!, { key: "Escape" }),
      () => fireEvent.keyDown(document.activeElement!, { key: "Tab" }),
      () => fireEvent.pointerDown(document.body),
    ]) {
      const { onClose } = show();
      close();
      expect(onClose).toHaveBeenCalledOnce();
      expect(screen.queryByRole("menu")).toBeNull();
    }
    expect(engine.mock.calls.filter(([{ key }]) => key === "Escape")).toEqual([]);
    document.body.removeEventListener("keydown", engine);
  });

  it("راست‌کلیک روی خودِ منو منوی مرورگر را باز نمی‌کند", () => {
    show();
    expect(fireEvent.contextMenu(screen.getByRole("menu"))).toBe(false);
  });
});
