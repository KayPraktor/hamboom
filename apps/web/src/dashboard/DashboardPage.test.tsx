import { SdkError } from "@hamboom/sdk";
import type { BoardSummary, Team, Template } from "@hamboom/shared-types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SessionContext, type SessionValue } from "../auth/session-context.ts";
import { DashboardPage } from "./DashboardPage.tsx";

const { api, readBoardPreview } = vi.hoisted(() => ({
  readBoardPreview: vi.fn(),
  api: {
    boards: { list: vi.fn(), create: vi.fn() },
    templates: { list: vi.fn() },
    folders: { list: vi.fn() },
  },
}));
vi.mock("../api/client.ts", () => ({ api }));
vi.mock("../board/board-previews.ts", async (original) => ({
  ...(await original<object>()),
  readBoardPreview,
}));

const kanban: Template = {
  id: "t-kanban",
  slug: "kanban",
  title: "تخته‌ی کانبان",
  description: "کارها در سه ستون",
  category: "planning",
};
const personal = { id: "t0", name: "فضای شخصی" } as Team;
const shared = { id: "t1", name: "تیمِ طراحی" } as Team;

function board(over: Partial<BoardSummary> = {}): BoardSummary {
  return {
    id: "b1",
    title: "نقشه‌ی راه",
    thumbnailUrl: null,
    lastActivityAt: "2026-12-28T08:00:00.000Z",
    myRole: "owner",
    isFavorite: false,
    folderId: null,
    ...over,
  };
}

function open(teams: Team[] = [personal]) {
  const root = createRootRoute();
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/"] }),
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "/", component: DashboardPage }),
      createRoute({
        getParentRoute: () => root,
        path: "/b/$boardId",
        component: () => <p>خودِ بورد</p>,
      }),
    ]),
  });
  const session = { status: "authenticated", user: { id: "u1" }, teams } as SessionValue;
  render(
    <QueryClientProvider
      // همان `staleTime`ِ اپ (`main.tsx`)، وگرنه فهرستِ مانده در کش این‌جا دیده نمی‌شد.
      client={new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } })}
    >
      <SessionContext.Provider value={session}>
        <RouterProvider router={router as never} />
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
  return { router, user: userEvent.setup() };
}

const strip = () => screen.findByRole("region", { name: "شروعِ بوردِ تازه" });

beforeEach(() => {
  vi.resetAllMocks();
  api.boards.list.mockResolvedValue({ boards: [board()] });
  api.templates.list.mockResolvedValue({ templates: [kanban] });
  api.folders.list.mockResolvedValue({ folders: [] });
  readBoardPreview.mockResolvedValue(null);
});

describe("نوارِ شروع در صفحه‌ی اول", () => {
  it("قالب در خودِ صفحه است: یک کلیک بورد را می‌سازد و بازش می‌کند", async () => {
    api.boards.create.mockResolvedValue({ id: "b9" });
    const { router, user } = open();
    await user.click(await within(await strip()).findByRole("button", { name: /تخته‌ی کانبان/ }));
    expect(api.boards.create).toHaveBeenCalledExactlyOnceWith({ templateId: "t-kanban" });
    expect(await screen.findByText("خودِ بورد")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/b/b9");
  });

  it("بوردِ خالی اول است", async () => {
    open();
    await within(await strip()).findByRole("button", { name: /تخته‌ی کانبان/ });
    const list = within(await strip()).getByRole("list");
    expect(within(list).getAllByRole("button")[0]).toHaveTextContent("بوردِ خالی");
  });

  it("اگر ساختن نشود، دلیل را همان‌جا می‌گوید", async () => {
    api.boards.create.mockRejectedValue(
      new SdkError(409, "QUOTA_EXCEEDED", "سقفِ بوردِ این پلن پُر است."),
    );
    const { user } = open();
    await user.click(await within(await strip()).findByRole("button", { name: /بوردِ خالی/ }));
    expect(await within(await strip()).findByRole("alert")).toHaveTextContent("سقفِ بوردِ این پلن");
  });

  it("فضایی که در نوار انتخاب شده در «همه‌ی قالب‌ها» هم همان است", async () => {
    api.boards.create.mockResolvedValue({ id: "b9" });
    const { user } = open([personal, shared]);
    await user.selectOptions(within(await strip()).getByLabelText("فضای بورد"), "تیمِ طراحی");
    await user.click(within(await strip()).getByRole("button", { name: "همه‌ی قالب‌ها" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByLabelText("فضای بورد")).toHaveDisplayValue("تیمِ طراحی");
    await user.click(await dialog.findByRole("button", { name: /تخته‌ی کانبان/ }));
    expect(api.boards.create).toHaveBeenCalledExactlyOnceWith({
      templateId: "t-kanban",
      teamId: "t1",
    });
  });

  it("بی‌قالب هم نوار هست و بوردِ خالی را می‌سازد", async () => {
    api.templates.list.mockRejectedValue(new SdkError(503, "INTERNAL", "سرور در دسترس نیست."));
    open();
    expect(await within(await strip()).findByRole("button", { name: /بوردِ خالی/ })).toBeEnabled();
  });

  it("فقط در فهرستِ همه‌ی بوردهاست، نه در جستجو و نشان‌شده‌ها و سطل", async () => {
    const { user } = open();
    await strip();
    await user.type(screen.getByLabelText("جستجوی بورد"), "نقشه");
    expect(screen.queryByRole("region", { name: "شروعِ بوردِ تازه" })).toBeNull();
    await user.clear(screen.getByLabelText("جستجوی بورد"));
    await strip();
    for (const name of ["نشان‌شده‌ها", "سطلِ بازیافت"]) {
      await user.click(screen.getByRole("button", { name }));
      expect(screen.queryByRole("region", { name: "شروعِ بوردِ تازه" })).toBeNull();
    }
  });

  it("کسی که هنوز بوردی ندارد به همین نوار راهنمایی می‌شود", async () => {
    api.boards.list.mockResolvedValue({ boards: [] });
    open();
    expect(await screen.findByText(/هنوز بوردی نساخته‌اید/)).toHaveTextContent(
      "یکی از گزینه‌های بالا را انتخاب کنید",
    );
  });
});

describe("بیشتر از یک صفحه بورد", () => {
  const [a, b, c] = ["الف", "ب", "پ"].map((title) => board({ id: title, title }));
  const titles = () =>
    [...document.querySelectorAll(".board-card__title")].map((el) => el.textContent);
  const more = () => screen.queryByRole("button", { name: "نمایشِ بوردهای بیشتر" });
  /** پاسخِ سرور از روی cursor؛ کلیدِ خالی یعنی صفحه‌ی اول. */
  const serve = (pages: Record<string, { boards: BoardSummary[]; nextCursor: string | null }>) =>
    api.boards.list.mockImplementation(({ cursor = "" }: { cursor?: string }) =>
      Promise.resolve(pages[cursor]),
    );

  it("بقیه با دکمه می‌آیند و دکمه در پایان می‌رود، با همان جستجو", async () => {
    serve({
      "": { boards: [a!, b!], nextCursor: "c1" },
      c1: { boards: [c!], nextCursor: null },
    });
    const { user } = open();
    await user.type(await screen.findByLabelText("جستجوی بورد"), "x");
    await vi.waitFor(() => expect(titles()).toEqual(["الف", "ب"]));
    await user.click(more()!);
    await vi.waitFor(() => expect(titles()).toEqual(["الف", "ب", "پ"]));
    expect(more()).toBeNull();
    expect(api.boards.list).toHaveBeenLastCalledWith({ q: "x", cursor: "c1" });
  });

  it("وقتی همه‌ی بوردها دیده می‌شوند دکمه‌ای نیست", async () => {
    serve({ "": { boards: [a!], nextCursor: null } });
    open();
    await vi.waitFor(() => expect(titles()).toEqual(["الف"]));
    expect(more()).toBeNull();
  });

  it("★ بوردی که بعد از باز شدنِ صفحه بالا رفته با «بیشتر» گم نمی‌شود", async () => {
    serve({ "": { boards: [a!], nextCursor: "c1" } });
    const { user } = open();
    await vi.waitFor(() => expect(titles()).toEqual(["الف"]));
    // همکار روی «پ» کار کرده: از صفحه‌ی دوم به بالای صفحه‌ی اول رفته.
    serve({
      "": { boards: [c!, a!], nextCursor: "c2" },
      c1: { boards: [b!], nextCursor: null },
      c2: { boards: [b!], nextCursor: null },
    });
    await user.click(more()!);
    await vi.waitFor(() => expect(titles()).toEqual(["پ", "الف", "ب"]));
  });

  it("اگر بقیه نیامدند، بوردهای روی صفحه می‌مانند و دلیل زیرشان است", async () => {
    serve({ "": { boards: [a!], nextCursor: "c1" } });
    const { user } = open();
    await vi.waitFor(() => expect(titles()).toEqual(["الف"]));
    api.boards.list.mockRejectedValue(new SdkError(503, "INTERNAL", "سرور در دسترس نیست."));
    await user.click(more()!);
    expect(await screen.findByRole("alert")).toHaveTextContent("سرور در دسترس نیست.");
    expect(titles()).toEqual(["الف"]);
    expect(more()).toBeEnabled();
  });
});

describe("کارتِ بورد", () => {
  const card = async (title: string) =>
    (await screen.findByText(title)).closest<HTMLElement>(".board-card")!;

  it("تصویرِ همان بورد را نشان می‌دهد، اگر روی همین دستگاه باشد", async () => {
    readBoardPreview.mockImplementation((_user: string, id: string) =>
      Promise.resolve(id === "b1" ? "data:image/png;base64,AAAA" : null),
    );
    api.boards.list.mockResolvedValue({
      boards: [board(), board({ id: "b2", title: "بازاریابی" })],
    });
    open();
    await vi.waitFor(async () =>
      expect((await card("نقشه‌ی راه")).querySelector("img")).toHaveAttribute(
        "src",
        "data:image/png;base64,AAAA",
      ),
    );
    expect(readBoardPreview).toHaveBeenCalledWith("u1", "b1");
    expect((await card("نقشه‌ی راه")).querySelector(".board-note")).toBeNull();

    const other = await card("بازاریابی");
    expect(other.querySelector("img")).toBeNull();
    expect(other.querySelector(".board-note")).toHaveTextContent("ب");
  });

  it("بوردِ بی‌تصویر رنگِ خودش را دارد، نه رنگِ یکسان با بقیه", async () => {
    api.boards.list.mockResolvedValue({
      boards: Array.from({ length: 12 }, (_, i) => board({ id: `board-${i}`, title: `بورد ${i}` })),
    });
    open();
    await card("بورد 0");
    const notes = await vi.waitFor(() => {
      const found = [...document.querySelectorAll(".board-note")];
      expect(found).toHaveLength(12);
      return found;
    });
    expect(new Set(notes.map((n) => n.className)).size).toBeGreaterThan(3);
  });

  it("کلِ کارت یک پیوند به همان بورد است و زمانِ آخرین تغییر را می‌گوید", async () => {
    api.boards.list.mockResolvedValue({
      boards: [board({ lastActivityAt: "2020-01-05T08:00:00.000Z" })],
    });
    open();
    const link = within(await card("نقشه‌ی راه")).getByRole("link");
    expect(link).toHaveAttribute("href", "/b/b1");
    expect(link).toHaveTextContent("آخرین تغییر: ۱۳۹۸/۱۰/۱۵");
  });

  it("★ بازگشت از بورد ترتیبِ تازه را می‌آورد، نه فهرستِ نیم‌دقیقه پیش را", async () => {
    const older = board({ id: "b2", title: "برنامه‌ی هفته" });
    api.boards.list.mockResolvedValueOnce({ boards: [board(), older] });
    // کارِ همین حالا روی بوردِ دوم آن را بالا بُرده است.
    api.boards.list.mockResolvedValue({ boards: [older, board()] });
    const { user, router } = open();
    const titles = () =>
      [...document.querySelectorAll(".board-card__title")].map((el) => el.textContent);
    await card("برنامه‌ی هفته");
    expect(titles()).toEqual(["نقشه‌ی راه", "برنامه‌ی هفته"]);

    await user.click(within(await card("برنامه‌ی هفته")).getByRole("link"));
    await screen.findByText("خودِ بورد");
    router.history.back();

    await vi.waitFor(() => expect(titles()).toEqual(["برنامه‌ی هفته", "نقشه‌ی راه"]));
  });

  it("در سطل هم تصویر هست و دکمه‌ی بازیابی کنارش", async () => {
    readBoardPreview.mockResolvedValue("data:image/png;base64,AAAA");
    const { user } = open();
    await user.click(await screen.findByRole("button", { name: "سطلِ بازیافت" }));
    await screen.findByRole("button", { name: "بازیابی" });
    await vi.waitFor(async () =>
      expect((await card("نقشه‌ی راه")).querySelector("img")).not.toBeNull(),
    );
  });
});
