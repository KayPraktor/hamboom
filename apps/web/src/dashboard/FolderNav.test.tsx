import { SdkError } from "@hamboom/sdk";
import type { Team } from "@hamboom/shared-types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SessionContext, type SessionValue } from "../auth/session-context.ts";
import { FolderNav } from "./FolderNav.tsx";

const { api } = vi.hoisted(() => ({
  api: { teams: { create: vi.fn() }, folders: { list: vi.fn() } },
}));
vi.mock("../api/client.ts", () => ({ api }));

const establish = vi.fn();
const onSelect = vi.fn();
const session = {
  status: "authenticated",
  user: null,
  teams: [{ id: "t0", name: "فضای شخصی" } as Team],
  establish,
  retry: vi.fn(),
  signOut: vi.fn(),
} satisfies SessionValue;

function open() {
  const root = createRootRoute();
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/"] }),
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/",
        component: () => <FolderNav selection={{ kind: "all" }} onSelect={onSelect} />,
      }),
      createRoute({
        getParentRoute: () => root,
        path: "/team/$teamId",
        component: () => <p>صفحه‌ی تیم</p>,
      }),
    ]),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionContext.Provider value={session}>
        <RouterProvider router={router as never} />
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
  return { router, user: userEvent.setup() };
}

describe("ساختنِ تیم", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.folders.list.mockResolvedValue({ folders: [] });
  });

  it("تیم ساخته می‌شود، فهرستِ فضاها تازه می‌شود و صفحه‌ی همان تیم باز می‌شود", async () => {
    api.teams.create.mockResolvedValue({ id: "t9", name: "طراحی" });
    const { router, user } = open();
    await user.click(await screen.findByRole("button", { name: "تیمِ جدید" }));
    await user.type(screen.getByLabelText("نامِ تیمِ نو"), "  طراحی ");
    await user.click(screen.getByRole("button", { name: "ساختنِ تیم" }));
    expect(await screen.findByText("صفحه‌ی تیم")).toBeInTheDocument();
    expect(api.teams.create).toHaveBeenCalledExactlyOnceWith({ name: "طراحی" });
    expect(establish).toHaveBeenCalledOnce();
    expect(router.state.location.pathname).toBe("/team/t9");
  });

  it("خطای سرور همان‌جا دیده می‌شود و نامِ نوشته‌شده می‌مانَد", async () => {
    api.teams.create.mockRejectedValue(new SdkError(429, "RATE_LIMITED", "کمی صبر کن."));
    const { user } = open();
    await user.click(await screen.findByRole("button", { name: "تیمِ جدید" }));
    await user.type(screen.getByLabelText("نامِ تیمِ نو"), "طراحی");
    await user.click(screen.getByRole("button", { name: "ساختنِ تیم" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("کمی صبر کن.");
    expect(screen.getByLabelText("نامِ تیمِ نو")).toHaveValue("طراحی");
  });
});

describe("فضاها در صفحه‌ی باریک", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.folders.list.mockResolvedValue({ folders: [{ id: "f1", name: "کمپین" }] });
  });

  it("پشتِ یک دکمه‌اند و با انتخابِ فولدر دوباره بسته می‌شوند تا بوردها دیده شوند", async () => {
    const { user } = open();
    const toggle = await screen.findByRole("button", { name: "فضاها و فولدرها" });
    const spaces = document.getElementById(toggle.getAttribute("aria-controls")!);
    expect(spaces).toContainElement(await screen.findByRole("button", { name: /^کمپین/ }));
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(spaces).not.toHaveClass("folder-nav__section--open");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(spaces).toHaveClass("folder-nav__section--open");

    await user.click(screen.getByRole("button", { name: /^کمپین/ }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: "folder", folderId: "f1" }),
    );
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });
});
