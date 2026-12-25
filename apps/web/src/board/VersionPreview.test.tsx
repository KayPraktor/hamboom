import type { ElementChangeSet } from "@hamboom/canvas-core/sync";
import { SdkError } from "@hamboom/sdk";
import type { BoardVersion } from "@hamboom/shared-types";
import { createBoardDoc } from "@hamboom/ydoc-schema";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";

import { VersionPreview, type VersionPreviewProps } from "./VersionPreview.tsx";

const { versionSnapshot, createVersion } = vi.hoisted(() => ({
  versionSnapshot: vi.fn(),
  createVersion: vi.fn(),
}));
vi.mock("../api/client.ts", () => ({ api: { boards: { versionSnapshot, createVersion } } }));
// بومِ واقعی در jsdom بالا نمی‌آید؛ آنچه روی آن دیده می‌شود کارِ `e2e/versions.spec.ts` است.
vi.mock("@hamboom/canvas-core", () => ({ HamboomCanvas: () => null }));
vi.mock("@hamboom/canvas-sync", () => ({ createCanvasBinding: vi.fn() }));

const version: BoardVersion = {
  id: "v1",
  kind: "manual",
  label: "پیش از جلسه",
  createdAt: "2026-12-24T09:30:00.000Z",
  createdBy: null,
  expiresAt: null,
};
const changes = (deleted: string): ElementChangeSet => ({
  upserted: [],
  deleted: [deleted],
  origin: "local-user",
});

function renderPreview(props: Partial<VersionPreviewProps> = {}) {
  const changesTo = vi.fn<VersionPreviewProps["changesTo"]>(() => changes("x"));
  const onRestore = vi.fn();
  const onClose = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <VersionPreview
        boardId="b1"
        version={version}
        ready
        changesTo={changesTo}
        onRestore={onRestore}
        onClose={onClose}
        {...props}
      />
    </QueryClientProvider>,
  );
  return { changesTo, onRestore, onClose, unmount: view.unmount, user: userEvent.setup() };
}

const restore = () => screen.getByRole("button", { name: "بازگرداندنِ این نسخه" });
const loaded = () => vi.waitFor(() => expect(restore()).toBeEnabled());

describe("پیش‌نمایش و بازگردانیِ نسخه", () => {
  beforeEach(() => {
    versionSnapshot.mockReset();
    createVersion.mockReset();
    versionSnapshot.mockResolvedValue(Y.encodeStateAsUpdate(createBoardDoc()));
    createVersion.mockResolvedValue(version);
  });

  it("اول بوردِ فعلی را نگه می‌دارد، بعد بازمی‌گردانَد", async () => {
    const { onRestore, user } = renderPreview();
    createVersion.mockImplementation(() => {
      expect(onRestore).not.toHaveBeenCalled();
      return Promise.resolve(version);
    });
    await loaded();
    await user.click(restore());
    await vi.waitFor(() => expect(onRestore).toHaveBeenCalledExactlyOnceWith(changes("x")));
    expect(createVersion).toHaveBeenCalledExactlyOnceWith("b1", { kind: "pre_restore" });
  });

  it("کاری را که همکار وسطِ نگه‌داشتن کشیده هم حساب می‌کند", async () => {
    const { changesTo, onRestore, user } = renderPreview();
    createVersion.mockImplementation(() => {
      changesTo.mockReturnValue(changes("drawn-meanwhile"));
      return Promise.resolve(version);
    });
    await loaded();
    await user.click(restore());
    await vi.waitFor(() =>
      expect(onRestore).toHaveBeenCalledExactlyOnceWith(changes("drawn-meanwhile")),
    );
  });

  it("اگر بوردِ فعلی نگه داشته نشود، بازنمی‌گردانَد", async () => {
    createVersion.mockRejectedValue(new SdkError(409, "CONFLICT", "سقفِ نسخه پر است."));
    const { onRestore, user } = renderPreview();
    await loaded();
    await user.click(restore());
    expect(await screen.findByRole("alert")).toHaveTextContent("سقفِ نسخه پر است.");
    expect(onRestore).not.toHaveBeenCalled();
  });

  it("بستنِ پنجره وسطِ کار یعنی انصراف", async () => {
    let finish = (_: BoardVersion): void => undefined;
    createVersion.mockReturnValue(new Promise<BoardVersion>((resolve) => (finish = resolve)));
    const { onRestore, unmount, user } = renderPreview();
    await loaded();
    await user.click(restore());
    unmount();
    finish(version);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onRestore).not.toHaveBeenCalled();
  });

  it("اگر بورد همین حالا همین شکل است، نه نسخه می‌سازد و نه چیزی را عوض می‌کند", async () => {
    const { onRestore, user } = renderPreview({ changesTo: () => null });
    await loaded();
    await user.click(restore());
    expect(await screen.findByText(/همین حالا/)).toBeInTheDocument();
    expect(createVersion).not.toHaveBeenCalled();
    expect(onRestore).not.toHaveBeenCalled();
  });

  it("تا بورد وصل و ذخیره نیست دکمه بسته است و دلیلش پیداست", async () => {
    renderPreview({ ready: false });
    expect(await screen.findByText(/هنوز ذخیره نشده/)).toBeInTheDocument();
    expect(restore()).toBeDisabled();
  });

  it("نسخه‌ای که باز نمی‌شود پیام می‌دهد و بازگردانی ندارد", async () => {
    versionSnapshot.mockRejectedValue(new SdkError(404, "NOT_FOUND", "این نسخه پیدا نشد."));
    renderPreview();
    expect(await screen.findByRole("alert")).toHaveTextContent("این نسخه پیدا نشد.");
    expect(restore()).toBeDisabled();
  });
});
