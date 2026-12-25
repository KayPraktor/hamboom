import { SdkError } from "@hamboom/sdk";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SharePanel } from "./SharePanel.tsx";

const { boards, teams } = vi.hoisted(() => ({
  boards: {
    access: vi.fn(),
    setAccess: vi.fn(),
    addMember: vi.fn(),
    setMemberRole: vi.fn(),
    removeMember: vi.fn(),
  },
  teams: { members: vi.fn() },
}));
vi.mock("../api/client.ts", () => ({ api: { boards, teams } }));

const person = (id: string, displayName: string) => ({
  id,
  displayName,
  avatarUrl: null,
  color: "#6965db",
});
const me = person("me", "امید");
const sara = person("u-sara", "سارا");
const reza = person("u-reza", "رضا");
const at = "2026-12-24T09:30:00.000Z";

function renderPanel() {
  const onClose = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SharePanel boardId="b1" teamId="t1" userId="me" onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose, user: userEvent.setup() };
}
/** سرور حالتِ تازه را هم نگه می‌دارد، نه فقط پاسخِ همان درخواست را. */
const saves = (result: { accessMode: string; linkActive: boolean; linkToken?: string }) =>
  boards.setAccess.mockImplementationOnce(() => {
    const { accessMode, linkActive } = result;
    boards.access.mockResolvedValue({ accessMode, linkActive, members: [] });
    return Promise.resolve(result);
  });
const mode = (name: string) => screen.findByRole("radio", { name });
const save = () => screen.getByRole("button", { name: "ذخیره‌ی دسترسی" });

describe("پنلِ اشتراک‌گذاری", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    boards.access.mockResolvedValue({ accessMode: "team", linkActive: false, members: [] });
    teams.members.mockResolvedValue({
      members: [me, sara, reza].map((user) => ({ user, role: "member", joinedAt: at })),
    });
  });

  it("حالتِ فعلی انتخاب است و تا چیزی عوض نشود ذخیره‌ای نیست", async () => {
    renderPanel();
    expect(await mode("اعضای تیم")).toBeChecked();
    expect(save()).toBeDisabled();
  });

  it("پیش از ذخیره می‌گوید با لینکی‌شدن هم‌تیمی‌ها دسترسی‌شان را از دست می‌دهند", async () => {
    const { user } = renderPanel();
    await user.click(await mode("هر کس لینک دارد، کامنت می‌گذارد"));
    expect(boards.setAccess).not.toHaveBeenCalled();
    expect(screen.getByText(/هم‌تیمی‌ها دیگر این بورد را نمی‌بینند/)).toBeInTheDocument();
  });

  it("لینک بعد از ذخیره نشان داده می‌شود، با توکن بعد از #، و کپی می‌شود", async () => {
    saves({ accessMode: "link_comment", linkActive: true, linkToken: "tok-1" });
    const { user } = renderPanel();
    await user.click(await mode("هر کس لینک دارد، کامنت می‌گذارد"));
    await user.click(save());
    expect(boards.setAccess).toHaveBeenCalledWith("b1", { accessMode: "link_comment" });
    const url = `${window.location.origin}/s#tok-1`;
    expect(await screen.findByRole("textbox", { name: "لینکِ بورد" })).toHaveValue(url);
    await user.click(screen.getByRole("button", { name: "کپی" }));
    expect(await navigator.clipboard.readText()).toBe(url);
    expect(await screen.findByRole("button", { name: "کپی شد" })).toBeInTheDocument();
  });

  it("عوض‌کردنِ حالت بینِ دو حالتِ لینک، لینکِ روی صفحه را نگه می‌دارد", async () => {
    saves({ accessMode: "link_view", linkActive: true, linkToken: "tok-1" });
    const { user } = renderPanel();
    await user.click(await mode("هر کس لینک دارد، می‌بیند"));
    await user.click(save());
    await screen.findByRole("textbox", { name: "لینکِ بورد" });
    saves({ accessMode: "link_edit", linkActive: true });
    await user.click(await mode("هر کس لینک دارد، ویرایش می‌کند"));
    await user.click(save());
    await waitFor(() => expect(boards.setAccess).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("textbox", { name: "لینکِ بورد" })).toHaveValue(
      `${window.location.origin}/s#tok-1`,
    );
  });

  it("لینکِ قبلی دیگر نشان‌دادنی نیست؛ لینکِ تازه فقط با تأیید، چون قبلی را از کار می‌اندازد", async () => {
    boards.access.mockResolvedValue({ accessMode: "link_view", linkActive: true, members: [] });
    saves({ accessMode: "link_view", linkActive: true, linkToken: "tok-2" });
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    const { user } = renderPanel();
    const fresh = await screen.findByRole("button", { name: "ساختِ لینکِ تازه" });
    expect(screen.queryByRole("textbox", { name: "لینکِ بورد" })).toBeNull();
    await user.click(fresh);
    expect(boards.setAccess).not.toHaveBeenCalled();
    await user.click(fresh);
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(boards.setAccess).toHaveBeenCalledWith("b1", {
      accessMode: "link_view",
      regenerate: true,
    });
    expect(await screen.findByRole("textbox", { name: "لینکِ بورد" })).toHaveValue(
      `${window.location.origin}/s#tok-2`,
    );
  });

  it("بستنِ لینک پیش از ذخیره می‌گوید که لینکِ فعلی از کار می‌افتد", async () => {
    boards.access.mockResolvedValue({ accessMode: "link_view", linkActive: true, members: [] });
    const { user } = renderPanel();
    await user.click(await mode("خصوصی"));
    expect(screen.getByText(/لینکِ فعلی برای همیشه از کار می‌افتد/)).toBeInTheDocument();
  });

  it("هم‌تیمی با نقش اضافه می‌شود؛ خودم و کسی که از قبل هست در فهرست نیستند", async () => {
    boards.access.mockResolvedValue({
      accessMode: "private",
      linkActive: false,
      members: [{ user: reza, role: "viewer", addedBy: "me", addedAt: at }],
    });
    boards.addMember.mockResolvedValue({ userId: sara.id, role: "commenter" });
    const { user } = renderPanel();
    const who = await screen.findByRole("combobox", { name: "هم‌تیمی" });
    expect(
      within(who)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["انتخابِ هم‌تیمی…", "سارا"]);
    const add = screen.getByRole("button", { name: "افزودن" });
    expect(add).toBeDisabled();
    await user.selectOptions(who, "سارا");
    await user.selectOptions(
      screen.getByRole("combobox", { name: "نقشِ تازه‌وارد" }),
      "کامنت‌گذار",
    );
    await user.click(add);
    expect(boards.addMember).toHaveBeenCalledWith("b1", { userId: sara.id, role: "commenter" });
  });

  it("نقشِ عضو عوض می‌شود و خودش حذف", async () => {
    boards.access.mockResolvedValue({
      accessMode: "private",
      linkActive: false,
      members: [{ user: reza, role: "viewer", addedBy: "me", addedAt: at }],
    });
    boards.setMemberRole.mockResolvedValue({ userId: reza.id, role: "editor" });
    boards.removeMember.mockResolvedValue(undefined);
    const { user } = renderPanel();
    await user.selectOptions(await screen.findByRole("combobox", { name: "نقشِ رضا" }), "ویرایشگر");
    expect(boards.setMemberRole).toHaveBeenCalledWith("b1", reza.id, { role: "editor" });
    await user.click(screen.getByRole("button", { name: "حذفِ رضا" }));
    expect(boards.removeMember).toHaveBeenCalledWith("b1", reza.id);
  });

  it("در حالتِ تیم می‌گوید نقشِ این‌جا دسترسیِ تیم را کم نمی‌کند", async () => {
    renderPanel();
    expect(await screen.findByText(/کمترش نمی‌کند/)).toBeInTheDocument();
  });

  it("فضایی که کسِ دیگری ندارد، به‌جای فهرستِ خالی راهِ بعدی را می‌گوید", async () => {
    teams.members.mockResolvedValue({ members: [{ user: me, role: "owner", joinedAt: at }] });
    renderPanel();
    expect(await screen.findByText(/کسِ دیگری در این فضا نیست/)).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "هم‌تیمی" })).toBeNull();
  });

  it("خطای سرور دیده می‌شود", async () => {
    boards.setAccess.mockRejectedValue(new SdkError(403, "FORBIDDEN", "اجازه نداری."));
    const { user } = renderPanel();
    await user.click(await mode("خصوصی"));
    await user.click(save());
    expect(await screen.findByRole("alert")).toHaveTextContent("اجازه نداری.");
  });

  it("Esc می‌بندد", async () => {
    const { onClose, user } = renderPanel();
    await mode("خصوصی");
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});
