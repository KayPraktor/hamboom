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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SharedLinkPage } from "../board/SharedLinkPage.tsx";
import { IndexRedirect } from "../routes/IndexRedirect.tsx";
import { LoginPage } from "./LoginPage.tsx";
import { RequireAuth } from "./RequireAuth.tsx";
import { SessionProvider } from "./session.tsx";

const { api } = vi.hoisted(() => ({
  api: {
    auth: { refresh: vi.fn(), requestOtp: vi.fn(), verifyOtp: vi.fn() },
    me: { get: vi.fn() },
    links: { resolve: vi.fn() },
    setAccessToken: vi.fn(),
  },
}));
vi.mock("../api/client.ts", () => ({ api, setSessionEndedHandler: vi.fn() }));

/** همان گاردها و صفحه‌های اپ، فقط با بوردی که بوم ندارد (jsdom موتورِ بوم را بار نمی‌کند). */
function open(url: string) {
  const root = createRootRoute();
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [url] }),
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "/", component: IndexRedirect }),
      createRoute({
        getParentRoute: () => root,
        path: "/login",
        component: LoginPage,
      }),
      createRoute({
        getParentRoute: () => root,
        path: "/s",
        component: () => (
          <RequireAuth returnHere>
            <SharedLinkPage />
          </RequireAuth>
        ),
      }),
      createRoute({
        getParentRoute: () => root,
        path: "/b/$boardId",
        component: () => (
          <RequireAuth returnHere>
            <p>خودِ بورد</p>
          </RequireAuth>
        ),
      }),
      createRoute({
        getParentRoute: () => root,
        path: "/dashboard",
        component: () => (
          <RequireAuth>
            <p>داشبورد</p>
          </RequireAuth>
        ),
      }),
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

async function logIn(): Promise<void> {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("شماره‌ی موبایل"), "09121234567");
  await user.click(screen.getByRole("button", { name: "ارسال کد" }));
  await user.type(await screen.findByLabelText("کد ورود"), "424242");
  await user.click(screen.getByRole("button", { name: "ورود" }));
}

describe("رسیدن به مقصد بعد از ورود", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.auth.refresh.mockResolvedValue(false);
    api.auth.requestOtp.mockResolvedValue(undefined);
    api.auth.verifyOtp.mockResolvedValue(undefined);
    api.me.get.mockResolvedValue({ user: { id: "u1", displayName: "سارا" }, teams: [] });
    api.links.resolve.mockResolvedValue({ boardId: "b1", role: "commenter" });
  });

  it("لینکِ اشتراک: ورود، بعد خودِ بورد", async () => {
    const router = open("/s#secret-token");
    await screen.findByLabelText("شماره‌ی موبایل");
    // ★ نشانیِ صفحه‌ی ورود در هدرِ Referer ِ هر درخواست هست و با رفرش هم به سرور می‌رود؛ توکن نباید در آن باشد.
    expect(router.state.location.href).toBe("/login");
    await logIn();
    expect(await screen.findByText("خودِ بورد")).toBeInTheDocument();
    expect(api.links.resolve).toHaveBeenCalledWith({ linkToken: "secret-token" });
    // توکن در نشانیِ بورد نمی‌مانَد و «برگشت» دوباره به آن نمی‌رسد.
    expect(router.state.location.href).toBe("/b/b1");
  });

  it("نشانیِ یک گفت‌وگو با همان پارامترش برمی‌گردد", async () => {
    const router = open("/b/b1?thread=t1");
    await logIn();
    expect(await screen.findByText("خودِ بورد")).toBeInTheDocument();
    expect(router.state.location.href).toBe("/b/b1?thread=t1");
  });

  it("ورودِ معمولی به داشبورد می‌رود، و مقصدی که در نشانی نوشته شده نادیده است", async () => {
    open("/login?next=https%3A%2F%2Fevil.example");
    await logIn();
    expect(await screen.findByText("داشبورد")).toBeInTheDocument();
  });

  it("لینکِ باطل‌شده پیامِ خودش را دارد، نه صفحه‌ی خالی", async () => {
    api.auth.refresh.mockResolvedValue(true);
    api.links.resolve.mockRejectedValue(
      new SdkError(404, "NOT_FOUND", "لینک نامعتبر یا غیرفعال است."),
    );
    open("/s#old-token-000");
    expect(await screen.findByRole("alert")).toHaveTextContent("لینک نامعتبر یا غیرفعال است.");
  });

  it("لینکِ بی‌توکن به سرور نمی‌رود", async () => {
    api.auth.refresh.mockResolvedValue(true);
    open("/s");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(api.links.resolve).not.toHaveBeenCalled();
  });
});

describe("سرور در دسترس نیست", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.auth.refresh.mockRejectedValue(new TypeError("Failed to fetch"));
    api.me.get.mockResolvedValue({ user: { id: "u1", displayName: "سارا" }, teams: [] });
  });
  afterEach(() => vi.useRealTimers());

  const giveUp = () => act(() => vi.advanceTimersByTimeAsync(60_000));

  it("★★ همین را می‌گوید و کاربر در همان نشانی می‌مانَد؛ با وصل‌شدن همان بورد باز می‌شود", async () => {
    const router = open("/b/b1?thread=t1");
    await giveUp();
    expect(await screen.findByRole("alert")).toHaveTextContent("اتصال برقرار نیست");
    expect(router.state.location.href).toBe("/b/b1?thread=t1");

    api.auth.refresh.mockResolvedValue(true);
    fireEvent.click(screen.getByRole("button", { name: "دوباره تلاش کن" }));
    expect(await screen.findByText("خودِ بورد")).toBeInTheDocument();
    expect(router.state.location.href).toBe("/b/b1?thread=t1");
  });

  it.each(["/", "/login", "/dashboard"])("%s فرمِ ورود نشان نمی‌دهد", async (url) => {
    open(url);
    await giveUp();
    expect(await screen.findByRole("alert")).toHaveTextContent("اتصال برقرار نیست");
    expect(screen.queryByLabelText("شماره‌ی موبایل")).toBeNull();
  });
});
