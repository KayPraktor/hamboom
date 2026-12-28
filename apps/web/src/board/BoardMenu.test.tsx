import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import { BoardMenu, type BoardMenuProps } from "./BoardMenu.tsx";

const noop = () => undefined;
function renderMenu(props: Partial<BoardMenuProps>) {
  render(
    <BoardMenu
      canEdit
      isOwner
      showGrid
      snapEnabled
      showPeerCursors
      showResolved={false}
      onToggleGrid={noop}
      onToggleSnap={noop}
      onToggleCursors={noop}
      onToggleResolved={noop}
      onUndo={noop}
      onRedo={noop}
      onRename={noop}
      onDelete={noop}
      onExport={noop}
      onHistory={noop}
      onClose={noop}
      {...props}
    />,
  );
}
/** نامِ فرمان‌ها بی‌آیکونشان. */
const commands = () =>
  screen.getAllByRole("menuitem").map((item) => item.lastChild?.textContent?.trim());

it("هر نقش فقط فرمان‌های خودش را می‌بیند؛ اشتراک‌گذاری دکمه‌ی جدای خودش را دارد", () => {
  renderMenu({});
  expect(commands()).toEqual([
    "واگرد",
    "ازنو",
    "خروجی…",
    "تاریخچه…",
    "تغییرِ نامِ بورد",
    "حذفِ بورد",
  ]);
});

it("بیننده فقط خروجی می‌گیرد", () => {
  renderMenu({ canEdit: false, isOwner: false });
  expect(commands()).toEqual(["خروجی…"]);
});

it("شبکه با منو خاموش و روشن می‌شود و منو همان حالت را نشان می‌دهد", async () => {
  const onToggleGrid = vi.fn();
  renderMenu({ showGrid: true, onToggleGrid });
  const grid = screen.getByRole("menuitemcheckbox", { name: "شبکه" });
  expect(grid).toBeChecked();
  await userEvent.click(grid);
  expect(onToggleGrid).toHaveBeenCalledOnce();
});
