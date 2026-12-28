import { SdkError } from "@hamboom/sdk";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LoginPage } from "../auth/LoginPage.tsx";
import { SessionProvider } from "../auth/session.tsx";
import { InviteAcceptPage } from "./InviteAcceptPage.tsx";
import { TeamPage } from "./TeamPage.tsx";

const { api } = vi.hoisted(() => ({
  api: {
    auth: { refresh: vi.fn(), requestOtp: vi.fn(), verifyOtp: vi.fn() },
    me: { get: vi.fn() },
    teams: { get: vi.fn(), members: vi.fn(), createInvite: vi.fn(), acceptInvite: vi.fn() },
    setAccessToken: vi.fn(),
  },
}));
vi.mock("../api/client.ts", () => ({ api, setSessionEndedHandler: vi.fn() }));

function open(url: string) {
  const root = createRootRoute();
  const page = (path: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path, component });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [url] }),
    routeTree: root.addChildren([
      page("/login", LoginPage),
      page("/invite", InviteAcceptPage),
      page("/team/$teamId", TeamPage),
      page("/dashboard", () => <p>داشبورد</p>),
    ]),
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <SessionProvider>
        <RouterProvider router={router as never} />
      </SessionProvider>
    </QueryClientProvider>,
  );
  return router;
}

beforeEach(() => {
  vi.clearAllMocks();
  api.auth.refresh.mockResolvedValue(true);
  api.auth.requestOtp.mockResolvedValue(undefined);
  api.auth.verifyOtp.mockResolvedValue(undefined);
  api.me.get.mockResolvedValue({ user: { id: "u1", displayName: "سارا" }, teams: [] });
  api.teams.get.mockResolvedValue({ id: "t1", name: "تیمِ ما", myRole: "admin" });
  api.teams.members.mockResolvedValue({ members: [] });
  api.teams.acceptInvite.mockResolvedValue({ teamId: "t1", role: "member" });
});

describe("دعوت‌کننده", () => {
  it("لینک را می‌گیرد تا خودش بفرستد: توکن بعد از #، همراهِ شماره‌ای که لینک برایش کار می‌کند", async () => {
    api.teams.createInvite.mockResolvedValue({ inviteId: "i1", token: "tok-1" });
    const user = userEvent.setup();
    open("/team/t1");
    await user.type(await screen.findByLabelText("شماره‌ی موبایلِ دعوت‌شونده"), "09121234567");
    await user.click(screen.getByRole("button", { name: "ساختِ لینکِ دعوت" }));

    const url = `${window.location.origin}/invite#tok-1`;
    expect(await screen.findByRole("textbox", { name: "لینکِ دعوت" })).toHaveValue(url);
    expect(screen.getByText(/۰۹۱۲۱۲۳۴۵۶۷/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "کپی" }));
    expect(await navigator.clipboard.readText()).toBe(url);
  });

  it("دعوتِ بعدی لینکِ خودش را نشان می‌دهد، نه «کپی شد»ِ قبلی را", async () => {
    api.teams.createInvite
      .mockResolvedValueOnce({ inviteId: "i1", token: "tok-1" })
      .mockResolvedValueOnce({ inviteId: "i2", token: "tok-2" });
    const user = userEvent.setup();
    open("/team/t1");
    for (const phone of ["09121234567", "09127654321"]) {
      await user.type(await screen.findByLabelText("شماره‌ی موبایلِ دعوت‌شونده"), phone);
      await user.click(screen.getByRole("button", { name: "ساختِ لینکِ دعوت" }));
      await user.click(await screen.findByRole("button", { name: "کپی" }));
      await screen.findByRole("button", { name: "کپی شد" });
    }
    expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}/invite#tok-2`);
  });
});

it("فضای شخصی فقط یک نفره است: به‌جای لینکی که کار نمی‌کند می‌گوید تیم بساز", async () => {
  api.teams.get.mockResolvedValue({
    id: "t1",
    name: "فضای شخصی",
    myRole: "owner",
    planCode: "personal",
  });
  open("/team/t1");
  expect(await screen.findByText(/یک تیم بساز/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "ساختِ لینکِ دعوت" })).toBeNull();
});

describe("دعوت‌شونده", () => {
  it("بی‌ورود: ورود، بعد پذیرش و داشبورد؛ توکن در نشانیِ ورود نیست", async () => {
    api.auth.refresh.mockResolvedValue(false);
    const user = userEvent.setup();
    const router = open("/invite#secret-token");
    await user.click(await screen.findByRole("link", { name: "ورود" }));
    await user.type(await screen.findByLabelText("شماره‌ی موبایل"), "09121234567");
    expect(router.state.location.href).toBe("/login");
    await user.click(screen.getByRole("button", { name: "ارسال کد" }));
    await user.type(await screen.findByLabelText("کد ورود"), "424242");
    await user.click(screen.getByRole("button", { name: "ورود" }));

    expect(await screen.findByText("داشبورد")).toBeInTheDocument();
    expect(api.teams.acceptInvite).toHaveBeenCalledExactlyOnceWith("secret-token");
    expect(router.state.location.href).toBe("/dashboard");
  });

  it("با شماره‌ی اشتباه پیامِ سرور را می‌بیند", async () => {
    api.teams.acceptInvite.mockRejectedValue(
      new SdkError(403, "FORBIDDEN", "این دعوت برای شماره‌ی دیگری است."),
    );
    open("/invite#secret-token");
    expect(await screen.findByRole("alert")).toHaveTextContent("این دعوت برای شماره‌ی دیگری است.");
  });

  it("سرور در دسترس نبود: همین را می‌گوید، نه «در حال پذیرش»ِ بی‌پایان؛ و با وصل‌شدن می‌پذیرد", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      api.auth.refresh.mockRejectedValue(new TypeError("Failed to fetch"));
      open("/invite#tok-1");
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(await screen.findByRole("alert")).toHaveTextContent("اتصال برقرار نیست");
      expect(api.teams.acceptInvite).not.toHaveBeenCalled();

      api.auth.refresh.mockResolvedValue(true);
      fireEvent.click(screen.getByRole("button", { name: "دوباره تلاش کن" }));
      expect(await screen.findByText("داشبورد")).toBeInTheDocument();
      expect(api.teams.acceptInvite).toHaveBeenCalledExactlyOnceWith("tok-1");
    } finally {
      vi.useRealTimers();
    }
  });

  it("نشانیِ بی‌توکن به سرور نمی‌رود، ولی لینکِ کاملی که بعدش در همان تب باز شود کار می‌کند", async () => {
    const router = open("/invite");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(api.teams.acceptInvite).not.toHaveBeenCalled();
    await act(() => router.navigate({ to: "/invite", hash: "tok-1" } as never));
    expect(await screen.findByText("داشبورد")).toBeInTheDocument();
    expect(api.teams.acceptInvite).toHaveBeenCalledExactlyOnceWith("tok-1");
  });
});
