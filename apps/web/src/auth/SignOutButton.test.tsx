import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import { SessionContext, type SessionValue } from "./session-context.ts";
import { SignOutButton } from "./SignOutButton.tsx";

function show(signOut: SessionValue["signOut"]): void {
  const value: SessionValue = {
    status: "authenticated",
    user: null,
    teams: [],
    establish: vi.fn(),
    retry: vi.fn(),
    signOut,
  };
  render(
    <SessionContext.Provider value={value}>
      <SignOutButton />
    </SessionContext.Provider>,
  );
}

it("★★ خروجی که انجام نشد گفته می‌شود — کاربر نباید با خیالِ راحت از پشتِ کامپیوتر بلند شود", async () => {
  show(vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
  await userEvent.click(screen.getByRole("button", { name: "خروج" }));
  expect((await screen.findByRole("alert")).textContent).toContain("هنوز واردِ حساب هستی");
  expect(screen.getByRole("button", { name: "خروج" })).toHaveProperty("disabled", false);
});

it("حینِ خروج دکمه دوباره زده نمی‌شود", async () => {
  const signOut = vi.fn(() => new Promise<void>(() => undefined));
  show(signOut);
  const button = screen.getByRole("button", { name: "خروج" });
  await userEvent.click(button);
  await userEvent.click(button);
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("alert")).toBeNull();
});
