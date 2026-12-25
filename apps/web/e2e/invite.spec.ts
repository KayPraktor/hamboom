import { expect, test } from "@playwright/test";

import { readFixtures } from "./fixtures.ts";
import { fillLogin, loginAs } from "./panel-ui.ts";

/** دعوتِ تیم با دو کاربر — M7 گام ۷٫۰. قاعده‌هایش (شماره‌ی دیگر، نقشِ عضوِ فعلی، تیمِ پُر) را `pnpm teams:invites` می‌سنجد. */
test("تیم، لینکِ دعوت، ورودِ مهمان، و بوردی که مهمان در همان تیم می‌سازد", async ({
  page: owner,
  browser,
}) => {
  const { plainPhone, targetPhone } = readFixtures();
  const guest = await (await browser.newContext()).newPage();
  const referers: string[] = [];
  guest.on("request", (request) => referers.push(request.headers().referer ?? ""));

  await loginAs(owner, plainPhone);
  await owner.getByRole("button", { name: "تیمِ جدید" }).click();
  await owner.getByLabel("نامِ تیمِ نو").fill("تیمِ طراحی");
  await owner.getByRole("button", { name: "ساختنِ تیم" }).click();
  await expect(owner.getByRole("heading", { name: "تیمِ طراحی" })).toBeVisible();

  await owner.getByLabel("شماره‌ی موبایلِ دعوت‌شونده").fill(targetPhone);
  await owner.getByRole("button", { name: "ساختِ لینکِ دعوت" }).click();
  const link = await owner.getByRole("textbox", { name: "لینکِ دعوت" }).inputValue();
  expect(link).toMatch(/\/invite#[\w-]{32}$/);

  await guest.goto(link);
  await guest.getByRole("link", { name: "ورود" }).click();
  await fillLogin(guest, targetPhone);
  await expect(guest).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
  expect(referers.filter((r) => r.includes(link.split("#")[1]!))).toEqual([]);

  await guest.getByRole("button", { name: "بوردِ جدید" }).click();
  const dialog = guest.getByRole("dialog");
  await dialog.getByLabel("فضای بورد").selectOption({ label: "تیمِ طراحی" });
  await dialog.getByRole("button", { name: /بوردِ خالی/ }).click();
  await expect(guest).toHaveURL(/\/b\//);

  await owner.reload();
  await expect(owner.locator(".member-list li")).toHaveCount(2);
  await owner.getByRole("link", { name: "← داشبورد" }).click();
  await owner.locator(".board-card__open").first().click();
  await expect(owner).toHaveURL(guest.url());
  await guest.context().close();
});
