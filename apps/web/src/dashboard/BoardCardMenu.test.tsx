import { SdkError } from "@hamboom/sdk";
import type { BoardSummary } from "@hamboom/shared-types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BoardCardMenu } from "./BoardCardMenu.tsx";

const { duplicate } = vi.hoisted(() => ({ duplicate: vi.fn() }));
vi.mock("../api/client.ts", () => ({
  api: {
    boards: { duplicate, get: () => Promise.resolve({ teamId: "t1", folderId: null }) },
    folders: { list: () => Promise.resolve({ folders: [] }) },
  },
}));

const board = { id: "b1", title: "بوردِ من", myRole: "editor" } as BoardSummary;

function renderMenu() {
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BoardCardMenu board={board} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose, user: userEvent.setup() };
}

const item = () => screen.getByRole("menuitem", { name: "تکثیر" });

describe("تکثیر در منوی کارت", () => {
  beforeEach(() => {
    duplicate.mockReset();
  });

  it("همین بورد را کپی می‌کند و منو را می‌بندد", async () => {
    duplicate.mockResolvedValue({ id: "b2" });
    const { onClose, user } = renderMenu();
    await user.click(item());
    expect(duplicate).toHaveBeenCalledExactlyOnceWith("b1");
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("تا کپی تمام نشده کلیکِ دوم بوردِ دوم نمی‌سازد", async () => {
    duplicate.mockReturnValue(new Promise(() => undefined));
    const { user } = renderMenu();
    await user.click(item());
    await user.click(screen.getByRole("menuitem", { name: "در حال تکثیر…" }));
    expect(duplicate).toHaveBeenCalledOnce();
  });

  it("اگر سقفِ پلن پُر باشد منو باز می‌مانَد و دلیل را می‌گوید", async () => {
    duplicate.mockRejectedValue(new SdkError(409, "QUOTA_EXCEEDED", "سقفِ بوردِ این پلن پُر است."));
    const { onClose, user } = renderMenu();
    await user.click(item());
    expect(await screen.findByRole("alert")).toHaveTextContent("سقفِ بوردِ این پلن پُر است.");
    expect(onClose).not.toHaveBeenCalled();
  });
});
