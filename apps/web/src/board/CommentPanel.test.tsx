import { SdkError } from "@hamboom/sdk";
import type { CommentAnchor, CommentThread } from "@hamboom/shared-types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CommentPanel, type CommentPanelProps } from "./CommentPanel.tsx";

const comments = vi.hoisted(() => ({
  mentionable: vi.fn(),
  create: vi.fn(),
  reply: vi.fn(),
  edit: vi.fn(),
  remove: vi.fn(),
  resolve: vi.fn(),
  unresolve: vi.fn(),
  markMentionsRead: vi.fn(),
}));
vi.mock("../api/client.ts", () => ({ api: { comments } }));

const ME = "aaaaaaaa-0000-4000-8000-000000000001";
const SARA = "aaaaaaaa-0000-4000-8000-000000000002";
const person = (id: string, displayName: string) => ({
  id,
  displayName,
  avatarUrl: null,
  color: "#6965db",
});
const me = person(ME, "علی");
const sara = person(SARA, "سارا محمدی");
const at = "2026-12-24T09:30:00.000Z";
const anchor: CommentAnchor = { kind: "point", x: 1, y: 2 };

const thread: CommentThread = {
  id: "t1",
  boardId: "b1",
  anchor,
  createdBy: sara,
  createdAt: at,
  resolvedAt: null,
  resolvedBy: null,
  comments: [
    {
      id: "c1",
      threadId: "t1",
      author: sara,
      body: `<@${ME}> این را <b>ببین</b>`,
      mentions: [me],
      createdAt: at,
      editedAt: null,
    },
    {
      id: "c2",
      threadId: "t1",
      author: me,
      body: "دیدم",
      mentions: [],
      createdAt: at,
      editedAt: at,
    },
  ],
};

function renderPanel(over: Partial<CommentPanelProps> = {}) {
  const props = { onWrote: vi.fn(), onCreated: vi.fn(), onLocate: vi.fn(), onClose: vi.fn() };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CommentPanel
        boardId="b1"
        userId={ME}
        target={{ kind: "thread", thread }}
        canComment
        isOwner={false}
        {...props}
        {...over}
      />
    </QueryClientProvider>,
  );
  return { ...props, user: userEvent.setup() };
}

const box = (name = "پاسخ") => screen.getByRole("textbox", { name });
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("پنلِ گفت‌وگو", () => {
  beforeEach(() => {
    for (const fn of Object.values(comments)) fn.mockReset();
    comments.mentionable.mockResolvedValue({ users: [me, sara] });
    comments.markMentionsRead.mockResolvedValue(undefined);
  });

  it("★ متن همان‌طور که نوشته شده، منشن با نام، و هیچ شناسه‌ای روی صفحه", () => {
    renderPanel();
    const [first, second] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent("سارا محمدی");
    expect(first).toHaveTextContent("@علی این را <b>ببین</b>");
    expect(first!.querySelector("b")).toBeNull();
    expect(first).not.toHaveTextContent("ویرایش‌شده");
    expect(second).toHaveTextContent("ویرایش‌شده");
    expect(document.body).not.toHaveTextContent(ME);
  });

  it("پاسخ با Ctrl+Enter می‌رود، جعبه خالی می‌شود و همکارها باخبر می‌شوند", async () => {
    comments.reply.mockResolvedValue({});
    const { onWrote, user } = renderPanel();
    await user.type(box(), "خطِ یک{Enter}خطِ دو{Control>}{Enter}{/Control}");
    expect(comments.reply).toHaveBeenCalledExactlyOnceWith("t1", { body: "خطِ یک\nخطِ دو" });
    await waitFor(() => expect(box()).toHaveValue(""));
    expect(onWrote).toHaveBeenCalledTimes(1);
  });

  it("★ فرستادن که نشود، متنِ کاربر می‌مانَد و علتش را می‌بیند", async () => {
    comments.reply.mockRejectedValue(new SdkError(409, "CONFLICT", "گفت‌وگو بسته است."));
    const { onWrote, user } = renderPanel();
    await user.type(box(), "متنِ مهم");
    await user.click(button("فرستادن"));
    expect(await screen.findByRole("alert")).toHaveTextContent("گفت‌وگو بسته است.");
    expect(box()).toHaveValue("متنِ مهم");
    expect(onWrote).not.toHaveBeenCalled();
  });

  it("متنِ خالی فرستادنی نیست", async () => {
    const { user } = renderPanel();
    expect(button("فرستادن")).toBeDisabled();
    await user.type(box(), "   {Control>}{Enter}{/Control}");
    expect(button("فرستادن")).toBeDisabled();
    expect(comments.reply).not.toHaveBeenCalled();
  });

  it("★ با @ همکار را پیشنهاد می‌دهد و در پیام شناسه‌اش می‌رود، نه نامش", async () => {
    comments.reply.mockResolvedValue({});
    const { user } = renderPanel();
    await waitFor(() => expect(comments.mentionable).toHaveBeenCalled());
    await user.type(box(), "سلام @سا");
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["سارا محمدی"]);
    await user.keyboard("{Enter}");
    expect(box()).toHaveValue("سلام @سارا محمدی ");
    expect(screen.queryByRole("option")).toBeNull();
    await user.click(button("فرستادن"));
    expect(comments.reply).toHaveBeenCalledWith("t1", { body: `سلام <@${SARA}>` });
  });

  it("★ کسی که بعد از باز شدنِ پنل به بورد آمده هم با @ پیشنهاد می‌شود، و خودم هرگز", async () => {
    comments.mentionable.mockResolvedValue({ users: [me] });
    const { user } = renderPanel();
    await waitFor(() => expect(comments.mentionable).toHaveBeenCalledTimes(1));
    comments.mentionable.mockResolvedValue({ users: [me, sara] });
    await user.type(box(), "@");
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual([
      "سارا محمدی",
    ]);
    // هر @ یک بار می‌پرسد، نه هر حرف.
    await user.type(box(), "سا");
    expect(comments.mentionable).toHaveBeenCalledTimes(2);
  });

  it("★ هم‌نامی که حینِ نوشتن می‌رسد جای کسی را که انتخاب شده نمی‌گیرد", async () => {
    comments.reply.mockResolvedValue({});
    const { user } = renderPanel();
    await waitFor(() => expect(comments.mentionable).toHaveBeenCalled());
    await user.type(box(), "@سا{Enter}");
    const other = { ...sara, id: "9b2f6c1e-0f4a-4a53-9a3e-6a1b0c7d8e9f" };
    comments.mentionable.mockResolvedValue({ users: [me, other, sara] });
    await user.type(box(), "@");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2));
    await user.type(box(), "{Backspace}ببین");
    await user.click(button("فرستادن"));
    expect(comments.reply).toHaveBeenCalledWith("t1", { body: `<@${SARA}> ببین` });
  });

  it("★ Esc اول فهرستِ پیشنهاد را می‌بندد، بعد از جعبه‌ی پُر بیرون می‌رود، و بعد پنل را می‌بندد", async () => {
    const { onClose, user } = renderPanel();
    await waitFor(() => expect(comments.mentionable).toHaveBeenCalled());
    await user.type(box(), "@");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("option")).toBeNull();
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(box()).not.toHaveFocus();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("★ ویرایش فقط روی پیامِ خودم؛ مالکِ بورد پیامِ دیگری را فقط حذف می‌کند", () => {
    renderPanel({ isOwner: true });
    const [saras, mine] = screen.getAllByRole("listitem");
    expect(within(saras!).queryByRole("button", { name: "ویرایش" })).toBeNull();
    expect(within(saras!).getByRole("button", { name: "حذف" })).toBeVisible();
    expect(within(mine!).getByRole("button", { name: "ویرایش" })).toBeVisible();
  });

  it("کامنت‌گذارِ معمولی پیامِ دیگری را حذف نمی‌کند", () => {
    renderPanel();
    const [saras, mine] = screen.getAllByRole("listitem");
    expect(within(saras!).queryByRole("button")).toBeNull();
    expect(within(mine!).getByRole("button", { name: "حذف" })).toBeVisible();
  });

  it("★ ویرایش منشن را با نام نشان می‌دهد و با شناسه برمی‌گردانَد، حتی اگر آن نفر دیگر در فهرست نباشد", async () => {
    comments.mentionable.mockResolvedValue({ users: [me] });
    comments.edit.mockResolvedValue({});
    const mine = { ...thread.comments[1]!, body: `سلام <@${SARA}>`, mentions: [sara] };
    const { user } = renderPanel({
      target: { kind: "thread", thread: { ...thread, comments: [mine] } },
    });
    await user.click(button("ویرایش"));
    const editor = box("ویرایشِ پیام");
    expect(editor).toHaveValue("سلام @سارا محمدی");
    await user.type(editor, "!");
    await user.click(button("ذخیره"));
    expect(comments.edit).toHaveBeenCalledWith("c2", { body: `سلام <@${SARA}>!` });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "ویرایشِ پیام" })).toBeNull());
  });

  it("★ حذف می‌پرسد، و وقتی آخرین پیام است می‌گوید کلِ گفت‌وگو می‌رود", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { onClose, user } = renderPanel({
      target: { kind: "thread", thread: { ...thread, comments: [thread.comments[1]!] } },
    });
    await user.click(button("حذف"));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("کلِ گفت‌وگو"));
    expect(comments.remove).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    comments.remove.mockResolvedValue(undefined);
    await user.click(button("حذف"));
    expect(comments.remove).toHaveBeenCalledWith("c2");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    confirm.mockRestore();
  });

  it("حل‌شدن و بازکردن؛ گفت‌وگوی حل‌شده جعبه‌ی پاسخ ندارد", async () => {
    comments.resolve.mockResolvedValue(thread);
    const { user } = renderPanel();
    await user.click(button("حل شد"));
    expect(comments.resolve).toHaveBeenCalledWith("t1");
  });

  it("گفت‌وگوی حل‌شده", async () => {
    comments.unresolve.mockResolvedValue(thread);
    const { user } = renderPanel({
      target: { kind: "thread", thread: { ...thread, resolvedAt: at, resolvedBy: sara } },
    });
    expect(screen.getByText(/سارا محمدی این گفت‌وگو را حل‌شده علامت زد/)).toBeVisible();
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.click(button("بازکردنِ دوباره"));
    expect(comments.unresolve).toHaveBeenCalledWith("t1");
  });

  it("★ بیننده می‌خوانَد ولی هیچ کاری ندارد و فهرستِ همکاران هم برایش خوانده نمی‌شود", () => {
    renderPanel({ canComment: false });
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByRole("textbox")).toBeNull();
    for (const name of ["ویرایش", "حذف", "حل شد"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(comments.mentionable).not.toHaveBeenCalled();
  });

  it("کامنتِ تازه: با جایش فرستاده می‌شود و گفت‌وگوی ساخته‌شده باز می‌شود", async () => {
    comments.create.mockResolvedValue({ ...thread, id: "t9" });
    const { onCreated, user } = renderPanel({ target: { kind: "new", anchor } });
    expect(box("کامنتِ تازه")).toHaveFocus();
    await user.type(box("کامنتِ تازه"), "سلام");
    await user.click(button("فرستادن"));
    expect(comments.create).toHaveBeenCalledWith("b1", { anchor, body: "سلام" });
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith("t9"));
  });

  it("گفت‌وگویی که دیگر نیست", () => {
    renderPanel({ target: { kind: "thread", thread: undefined } });
    expect(screen.getByText("این گفت‌وگو دیگر نیست.")).toBeVisible();
  });

  it("★ بازکردنِ گفت‌وگویی که منشنم کرده همان را خوانده‌شده می‌کند، یک بار", async () => {
    renderPanel();
    await waitFor(() =>
      expect(comments.markMentionsRead).toHaveBeenCalledExactlyOnceWith({ threadId: "t1" }),
    );
  });

  it("بدونِ منشنِ من چیزی خوانده‌شده نمی‌شود", () => {
    renderPanel({ userId: SARA });
    expect(comments.markMentionsRead).not.toHaveBeenCalled();
  });
});
