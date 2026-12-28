import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { BoardMenu } from "./BoardMenu.tsx";
import { ExportPanel, type ExportPanelProps } from "./ExportPanel.tsx";

const noop = (): void => undefined;

function renderPanel(props: Partial<ExportPanelProps> = {}) {
  const onExport = vi.fn<ExportPanelProps["onExport"]>().mockResolvedValue(null);
  const onClose = vi.fn();
  render(
    <ExportPanel
      isEmpty={false}
      selectedIds={[]}
      frames={[]}
      onExport={onExport}
      onClose={onClose}
      {...props}
    />,
  );
  return { onExport: props.onExport ?? onExport, onClose, user: userEvent.setup() };
}

const download = () => screen.getByRole("button", { name: "دانلود" });

describe("پنلِ خروجی", () => {
  it("بی‌هیچ انتخابی کلِ بورد را PNG با وضوحِ ۲× می‌گیرد", async () => {
    const { onExport, user } = renderPanel();
    await user.click(download());
    expect(onExport).toHaveBeenCalledWith({
      format: "png",
      scope: { kind: "board" },
      scale: 2,
      transparent: false,
    });
  });

  it("فقط گزینه‌ای را نشان می‌دهد که برای آن قالب معنا دارد", async () => {
    const { user } = renderPanel();
    const scale = () => screen.queryByRole("group", { name: "وضوح" });
    const transparent = () => screen.queryByRole("checkbox", { name: "پس‌زمینه‌ی شفاف" });
    expect(scale()).toBeInTheDocument();
    expect(transparent()).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "SVG" }));
    expect(scale()).not.toBeInTheDocument();
    expect(transparent()).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "PDF" }));
    expect(scale()).toBeInTheDocument();
    expect(transparent()).not.toBeInTheDocument();
  });

  it("شفافیتِ انتخاب‌شده برای PNG به PDF نشت نمی‌کند", async () => {
    const { onExport, user } = renderPanel();
    await user.click(screen.getByRole("checkbox", { name: "پس‌زمینه‌ی شفاف" }));
    await user.click(screen.getByRole("radio", { name: "PDF" }));
    await user.click(download());
    expect(onExport).toHaveBeenCalledWith(
      expect.objectContaining({ format: "pdf", transparent: false }),
    );
  });

  it("«انتخاب‌شده‌ها» فقط وقتی هست که چیزی انتخاب شده باشد", () => {
    renderPanel();
    expect(screen.queryByRole("option", { name: /انتخاب‌شده‌ها/ })).not.toBeInTheDocument();
  });

  it.each([
    ["انتخاب‌شده‌ها (۲)", { kind: "selection", ids: ["a", "b"] }],
    ["فریم: ایده‌ها", { kind: "frame", id: "f2" }],
    ["فریم", { kind: "frame", id: "f3" }],
  ])("محدوده‌ی «%s» همان را خروجی می‌گیرد", async (label, scope) => {
    const { onExport, user } = renderPanel({
      selectedIds: ["a", "b"],
      frames: [
        { id: "f1", name: "اسپرینت" },
        { id: "f2", name: "ایده‌ها" },
        { id: "f3", name: null },
      ],
    });
    await user.selectOptions(screen.getByRole("combobox", { name: "محدوده" }), label);
    await user.click(download());
    expect(onExport).toHaveBeenCalledWith(expect.objectContaining({ scope }));
  });

  it("بوردِ خالی دکمه‌ی دانلود را می‌بندد و دلیلش را می‌گوید", () => {
    renderPanel({ isEmpty: true });
    expect(download()).toBeDisabled();
    expect(screen.getByText("بورد خالی است.")).toBeInTheDocument();
  });

  it("حینِ ساخت دکمه بسته است و بعد از موفقیت پنل بسته می‌شود", async () => {
    let finish: (warning: string | null) => void = noop;
    const { onClose, user } = renderPanel({
      onExport: () => new Promise((resolve) => (finish = resolve)),
    });
    await user.click(download());
    expect(screen.getByRole("button", { name: "در حال ساخت…" })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
    finish(null);
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("هشدار پنل را باز نگه می‌دارد تا خوانده شود", async () => {
    const { onClose, user } = renderPanel({ onExport: () => Promise.resolve("وضوح کم شد") });
    await user.click(download());
    expect(await screen.findByText("وضوح کم شد")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  // روی بوردِ خالی دکمه بسته است و هیچ‌چیزِ پنل فوکوس نمی‌گیرد؛ بعد از دانلود هم مرورگر فوکوس را رها می‌کند.
  it("Esc پنل را می‌بندد، حتی وقتی فوکوس داخلش نیست", async () => {
    const { onClose, user } = renderPanel({ isEmpty: true });
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("Esc وسطِ ساخت پنل را نمی‌بندد، وگرنه هشدارِ آخرِ کار دیده نمی‌شود", async () => {
    const { onClose, user } = renderPanel({ onExport: () => new Promise(noop) });
    await user.click(download());
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("شکست گفته می‌شود و می‌توان دوباره زد", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(noop);
    const { onClose, user } = renderPanel({ onExport: () => Promise.reject(new Error("x")) });
    await user.click(download());
    expect(await screen.findByRole("alert")).toHaveTextContent("خروجی ساخته نشد");
    expect(download()).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});

describe("منوی بورد", () => {
  it("بیننده هم می‌تواند خروجی بگیرد", async () => {
    const [onExport, onClose] = [vi.fn(), vi.fn()];
    render(
      <BoardMenu
        canEdit={false}
        isOwner={false}
        showGrid={false}
        snapEnabled={false}
        showPeerCursors
        onToggleGrid={noop}
        onToggleSnap={noop}
        onToggleCursors={noop}
        showResolved={false}
        onToggleResolved={noop}
        onUndo={noop}
        onRedo={noop}
        onRename={noop}
        onDelete={noop}
        onExport={onExport}
        onHistory={noop}
        onClose={onClose}
      />,
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "خروجی…" }));
    expect(onExport).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
