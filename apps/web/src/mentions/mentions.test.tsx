import type { Mention } from "@hamboom/shared-types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { InboxPage } from "./InboxPage.tsx";
import { MentionsLink } from "./MentionsLink.tsx";

const { myMentions, markMentionsRead } = vi.hoisted(() => ({
  myMentions: vi.fn(),
  markMentionsRead: vi.fn(),
}));
vi.mock("../api/client.ts", () => ({ api: { comments: { myMentions, markMentionsRead } } }));

const ME = "11111111-1111-4111-8111-111111111111";
const sara = { id: "u2", displayName: "سارا", avatarUrl: null, color: "#6965db" };
const mention = (over: Partial<Mention>): Mention => ({
  commentId: "c1",
  threadId: "t1",
  boardId: "b1",
  boardTitle: "نقشه‌ی راه",
  author: sara,
  body: `<@${ME}> این را ببین`,
  mentions: [{ id: ME, displayName: "امید", avatarUrl: null, color: "#6965db" }],
  createdAt: "2026-12-24T09:30:00.000Z",
  readAt: null,
  ...over,
});

function open(url = "/inbox", hideWhenZero = false) {
  const root = createRootRoute({
    component: () => (
      <>
        <MentionsLink hideWhenZero={hideWhenZero} />
        <Outlet />
      </>
    ),
  });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [url] }),
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "/", component: () => <p>خانه</p> }),
      createRoute({ getParentRoute: () => root, path: "/inbox", component: InboxPage }),
      createRoute({
        getParentRoute: () => root,
        path: "/b/$boardId",
        component: () => <p>خودِ بورد</p>,
      }),
    ]),
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  return router;
}

describe("منشن‌های من", () => {
  beforeEach(() => {
    myMentions.mockReset();
    markMentionsRead.mockReset();
    markMentionsRead.mockResolvedValue(undefined);
    myMentions.mockResolvedValue({
      items: [
        mention({}),
        mention({ commentId: "c0", threadId: "t0", readAt: "2026-12-24T10:00:00.000Z" }),
      ],
      unread: 1,
    });
  });

  it("هر ردیف می‌گوید چه کسی، در کدام بورد و چه نوشت؛ نام به‌جای شناسه", async () => {
    open();
    const rows = await screen.findAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("سارا");
    expect(rows[0]).toHaveTextContent("نقشه‌ی راه");
    expect(rows[0]).toHaveTextContent("@امید این را ببین");
    expect(rows[0]).not.toHaveTextContent(ME);
    expect(within(rows[0]!).getByText("خوانده‌نشده")).toBeInTheDocument();
    expect(within(rows[1]!).queryByText("خوانده‌نشده")).toBeNull();
  });

  it("کلیک همان گفت‌وگو را در بوردش باز می‌کند", async () => {
    const router = open();
    const [row] = await screen.findAllByRole("listitem");
    await userEvent.setup().click(within(row!).getByRole("link"));
    expect(await screen.findByText("خودِ بورد")).toBeInTheDocument();
    expect(router.state.location.href).toBe("/b/b1?thread=t1");
  });

  it("«همه را خوانده‌شده کن» همه را می‌خوانَد و شمارنده صفر می‌شود", async () => {
    open();
    const link = await screen.findByRole("link", { name: "منشن‌های من، ۱ خوانده‌نشده" });
    expect(link).toHaveTextContent("۱");
    myMentions.mockResolvedValue({
      items: [mention({ readAt: "2026-12-24T10:00:00.000Z" })],
      unread: 0,
    });
    await userEvent.setup().click(screen.getByRole("button", { name: "همه را خوانده‌شده کن" }));
    expect(markMentionsRead).toHaveBeenCalledWith({});
    await waitFor(() => expect(screen.getByRole("link", { name: "منشن‌های من" })).toBeVisible());
    expect(screen.queryByRole("button", { name: "همه را خوانده‌شده کن" })).toBeNull();
  });

  it("بی‌منشن، می‌گوید از کجا می‌آیند", async () => {
    myMentions.mockResolvedValue({ items: [], unread: 0 });
    open();
    expect(await screen.findByText(/هنوز کسی صدایت نزده/)).toBeInTheDocument();
  });

  it("روی بورد فقط وقتی چیزی خوانده‌نشده هست دیده می‌شود", async () => {
    myMentions.mockResolvedValue({
      items: [mention({ readAt: "2026-12-24T10:00:00.000Z" })],
      unread: 0,
    });
    open("/", true);
    expect(await screen.findByText("خانه")).toBeInTheDocument();
    await waitFor(() => expect(myMentions).toHaveBeenCalled());
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("شکستِ گرفتنِ فهرست دیده می‌شود", async () => {
    myMentions.mockRejectedValue(new Error("x"));
    open();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
