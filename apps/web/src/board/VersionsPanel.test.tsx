import { SdkError } from "@hamboom/sdk";
import type { BoardVersion } from "@hamboom/shared-types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BoardMenu } from "./BoardMenu.tsx";
import { VersionsPanel } from "./VersionsPanel.tsx";

const { versions, createVersion } = vi.hoisted(() => ({
  versions: vi.fn(),
  createVersion: vi.fn(),
}));
vi.mock("../api/client.ts", () => ({ api: { boards: { versions, createVersion } } }));

const sara = { id: "u1", displayName: "سارا", avatarUrl: null, color: "#6965db" };
const named: BoardVersion = {
  id: "v2",
  kind: "manual",
  label: "پیش از جلسه",
  createdAt: "2026-12-24T09:30:00.000Z",
  createdBy: sara,
  expiresAt: null,
};
const auto: BoardVersion = {
  id: "v1",
  kind: "auto",
  label: null,
  createdAt: "2026-12-20T23:20:00.000Z",
  createdBy: null,
  expiresAt: "2026-12-31T09:30:00.000Z",
};

function renderPanel(ready = true) {
  const onOpen = vi.fn();
  const onClose = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <VersionsPanel boardId="b1" ready={ready} onOpen={onOpen} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onOpen, onClose, user: userEvent.setup() };
}

const nameField = () => screen.getByRole("textbox", { name: "نامِ نسخه" });
const save = () => screen.getByRole("button", { name: "ثبتِ نسخه" });

describe("پنلِ تاریخچه", () => {
  beforeEach(() => {
    versions.mockReset();
    createVersion.mockReset();
    versions.mockResolvedValue({ versions: [named, auto] });
  });

  it("هر نسخه را با نام، سازنده، زمان و مهلتش نشان می‌دهد", async () => {
    renderPanel();
    const rows = await screen.findAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("پیش از جلسه");
    expect(rows[0]).toHaveTextContent("سارا");
    expect(rows[0]).toHaveTextContent("۳ دی ۱۴۰۵");
    // آخرین نسخه مهلت ندارد.
    expect(rows[0]).not.toHaveTextContent("می‌ماند");
    expect(rows[1]).toHaveTextContent("نسخه‌ی خودکار");
    expect(rows[1]).toHaveTextContent("تا ۱۴۰۵/۱۰/۱۰ می‌ماند");
  });

  it("کلیک روی نسخه همان را باز می‌کند", async () => {
    const { onOpen, user } = renderPanel();
    await user.click(await screen.findByRole("button", { name: /نسخه‌ی خودکار/ }));
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(auto);
  });

  it("نسخه‌ی نام‌دار می‌سازد، خانه را خالی می‌کند و فهرست را تازه می‌گیرد", async () => {
    createVersion.mockResolvedValue(named);
    const { user } = renderPanel();
    await screen.findAllByRole("listitem");
    expect(save()).toBeDisabled();
    await user.type(nameField(), "  پیش از جلسه ");
    await user.click(save());
    expect(createVersion).toHaveBeenCalledExactlyOnceWith("b1", {
      kind: "manual",
      label: "پیش از جلسه",
    });
    await vi.waitFor(() => expect(versions).toHaveBeenCalledTimes(2));
    expect(nameField()).toHaveValue("");
  });

  it("تا کارِ کاربر ذخیره نشده نسخه نمی‌سازد، و می‌گوید چرا", async () => {
    const { user } = renderPanel(false);
    await user.type(nameField(), "الف");
    expect(save()).toBeDisabled();
    expect(screen.getByText(/هنوز ذخیره نشده/)).toBeInTheDocument();
  });

  it("دلیلِ سرور را نشان می‌دهد و نام را نگه می‌دارد", async () => {
    createVersion.mockRejectedValue(new SdkError(409, "CONFLICT", "سقفِ نسخه پر است."));
    const { user } = renderPanel();
    await user.type(nameField(), "الف");
    await user.click(save());
    expect(await screen.findByRole("alert")).toHaveTextContent("سقفِ نسخه پر است.");
    expect(nameField()).toHaveValue("الف");
  });

  // مرورگر فوکوس را از دکمه‌ای که غیرفعال می‌شود برمی‌دارد؛ بعد از «ثبتِ نسخه» همین می‌شد.
  it("Esc پنل را می‌بندد، حتی وقتی فوکوس داخلش نیست", async () => {
    const { onClose, user } = renderPanel();
    nameField().blur();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("بوردِ بی‌نسخه می‌گوید نسخه‌ی خودکار کِی می‌آید", async () => {
    versions.mockResolvedValue({ versions: [] });
    renderPanel();
    expect(await screen.findByText(/هر شب/)).toBeInTheDocument();
  });
});

describe("«تاریخچه…» در منوی بورد", () => {
  const noop = (): void => undefined;
  const renderMenu = (canEdit: boolean, onHistory = noop) =>
    render(
      <BoardMenu
        canEdit={canEdit}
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
        onShare={noop}
        onExport={noop}
        onHistory={onHistory}
        onClose={noop}
      />,
    );
  const items = () =>
    within(screen.getByRole("menu"))
      .getAllByRole("menuitem")
      .map((item) => item.textContent);

  it("ویرایشگر آن را دارد", async () => {
    const onHistory = vi.fn();
    renderMenu(true, onHistory);
    await userEvent.setup().click(screen.getByRole("menuitem", { name: "تاریخچه…" }));
    expect(onHistory).toHaveBeenCalledOnce();
  });

  it("بیننده اصلاً نمی‌بیندش", () => {
    renderMenu(false);
    expect(items().join()).not.toContain("تاریخچه");
  });
});
