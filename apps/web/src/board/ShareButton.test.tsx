import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import { ShareButton } from "./ShareButton.tsx";

const { boards, teams } = vi.hoisted(() => ({
  boards: { access: vi.fn() },
  teams: { members: vi.fn() },
}));
vi.mock("../api/client.ts", () => ({ api: { boards, teams } }));

beforeEach(() => {
  vi.resetAllMocks();
  boards.access.mockResolvedValue({ accessMode: "team", linkActive: false, members: [] });
  teams.members.mockResolvedValue({ members: [] });
});

const button = () => screen.getByRole("button", { name: "اشتراک‌گذاری" });
const panel = () => screen.queryByRole("dialog", { name: "اشتراک‌گذاری" });

function renderButton() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ShareButton boardId="b1" teamId="t1" userId="me" />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

it("پنل را باز می‌کند و دسترسی را تا آن وقت از سرور نمی‌خواهد", async () => {
  const user = renderButton();
  expect(panel()).toBeNull();
  expect(button()).toHaveAttribute("aria-expanded", "false");
  expect(boards.access).not.toHaveBeenCalled();

  await user.click(button());
  expect(panel()).toBeVisible();
  expect(button()).toHaveAttribute("aria-expanded", "true");
  expect(boards.access).toHaveBeenCalledWith("b1");
});

it.each([
  ["همان دکمه", (user: ReturnType<typeof renderButton>) => user.click(button())],
  ["کلیدِ Esc", (user: ReturnType<typeof renderButton>) => user.keyboard("{Escape}")],
  [
    "کلیکِ بیرون",
    (user: ReturnType<typeof renderButton>) =>
      user.click(screen.getByRole("button", { name: "بستنِ پنل" })),
  ],
])("با %s بسته می‌شود", async (_, close) => {
  const user = renderButton();
  await user.click(button());
  await close(user);
  expect(panel()).toBeNull();
  expect(button()).toHaveAttribute("aria-expanded", "false");
});
