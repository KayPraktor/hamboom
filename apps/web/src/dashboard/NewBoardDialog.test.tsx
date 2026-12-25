import { SdkError } from "@hamboom/sdk";
import type { Team, Template } from "@hamboom/shared-types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readdirSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SessionContext, type SessionValue } from "../auth/session-context.ts";
import { NewBoardDialog } from "./NewBoardDialog.tsx";
import { templateThumbnail } from "./template-thumbnails.ts";

const { create, list } = vi.hoisted(() => ({ create: vi.fn(), list: vi.fn() }));
vi.mock("../api/client.ts", () => ({ api: { boards: { create }, templates: { list } } }));

const swot: Template = {
  id: "t-swot",
  slug: "swot",
  title: "تحلیل SWOT",
  description: "قوت‌ها و ضعف‌ها",
  category: "strategy",
};
const unknown: Template = { ...swot, id: "t-new", slug: "not-in-this-build", title: "قالبِ تازه" };

const personal = { id: "t0", name: "فضای شخصی" } as Team;
const shared = { id: "t1", name: "تیمِ طراحی" } as Team;

function renderDialog(teams: Team[] = [personal]) {
  const onClose = vi.fn();
  const onCreated = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SessionContext.Provider value={{ teams } as SessionValue}>
        <NewBoardDialog onClose={onClose} onCreated={onCreated} />
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
  return { onClose, onCreated, user: userEvent.setup() };
}

const choice = (name: RegExp) => screen.findByRole("button", { name });

describe("گالریِ بوردِ جدید", () => {
  beforeEach(() => {
    create.mockReset();
    list.mockReset();
    list.mockResolvedValue({ templates: [swot, unknown] });
  });

  it("بوردِ خالی اول است و بعد قالب‌ها، با همان ترتیبِ سرور", async () => {
    renderDialog();
    await choice(/تحلیل SWOT/);
    const names = within(screen.getByRole("list"))
      .getAllByRole("button")
      .map((b) => b.textContent);
    expect(names).toHaveLength(3);
    expect(names[0]).toContain("بوردِ خالی");
    expect(names[1]).toContain("قوت‌ها و ضعف‌ها");
    expect(names[2]).toContain("قالبِ تازه");
  });

  it("انتخابِ قالب همان قالب را می‌سازد و بوردِ نو را تحویل می‌دهد", async () => {
    create.mockResolvedValue({ id: "b1" });
    const { onCreated, user } = renderDialog();
    await user.click(await choice(/تحلیل SWOT/));
    expect(create).toHaveBeenCalledExactlyOnceWith({ templateId: "t-swot" });
    await vi.waitFor(() => expect(onCreated).toHaveBeenCalledExactlyOnceWith("b1"));
  });

  it("بوردِ خالی بدونِ قالب ساخته می‌شود", async () => {
    create.mockResolvedValue({ id: "b2" });
    const { onCreated, user } = renderDialog();
    await user.click(await choice(/بوردِ خالی/));
    expect(create).toHaveBeenCalledExactlyOnceWith({});
    await vi.waitFor(() => expect(onCreated).toHaveBeenCalledExactlyOnceWith("b2"));
  });

  it("کسی که عضوِ تیم هم هست انتخاب می‌کند بورد کجا ساخته شود؛ کسی که فقط فضای خودش را دارد نه", async () => {
    create.mockResolvedValue({ id: "b3" });
    const { user } = renderDialog([personal, shared]);
    await user.selectOptions(screen.getByLabelText("فضای بورد"), "تیمِ طراحی");
    await user.click(await choice(/تحلیل SWOT/));
    expect(create).toHaveBeenCalledExactlyOnceWith({ templateId: "t-swot", teamId: "t1" });
  });

  it("با یک فضا انتخابی نشان داده نمی‌شود", async () => {
    renderDialog();
    await choice(/بوردِ خالی/);
    expect(screen.queryByLabelText("فضای بورد")).toBeNull();
  });

  it("تا ساخت تمام نشده کلیکِ دوم بوردِ دوم نمی‌سازد", async () => {
    create.mockReturnValue(new Promise(() => undefined));
    const { user } = renderDialog();
    await user.click(await choice(/تحلیل SWOT/));
    await user.click(await choice(/بوردِ خالی/));
    expect(create).toHaveBeenCalledOnce();
  });

  it("سقفِ پلن: دلیل را همان‌جا می‌گوید و باز می‌مانَد", async () => {
    create.mockRejectedValue(new SdkError(409, "QUOTA_EXCEEDED", "سقفِ بوردِ این پلن پُر است."));
    const { onClose, onCreated, user } = renderDialog();
    await user.click(await choice(/تحلیل SWOT/));
    expect(await screen.findByRole("alert")).toHaveTextContent("سقفِ بوردِ این پلن پُر است.");
    expect(onCreated).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(await choice(/تحلیل SWOT/)).toBeEnabled();
  });

  it("اگر فهرستِ قالب‌ها نرسد، بوردِ خالی هنوز ساختنی است و تلاشِ دوباره ممکن", async () => {
    list.mockRejectedValueOnce(new SdkError(503, "INTERNAL", "سرور در دسترس نیست."));
    const { user } = renderDialog();
    expect(await screen.findByRole("alert")).toHaveTextContent("سرور در دسترس نیست.");
    expect(await choice(/بوردِ خالی/)).toBeEnabled();
    await user.click(await choice(/تلاشِ دوباره/));
    expect(await choice(/تحلیل SWOT/)).toBeEnabled();
  });

  it("بستن هیچ بوردی نمی‌سازد", async () => {
    const { onClose, user } = renderDialog();
    await user.click(await choice(/^بستن$/));
    expect(onClose).toHaveBeenCalledOnce();
    expect(create).not.toHaveBeenCalled();
  });
});

describe("تصویرِ قالب‌ها", () => {
  it("هر قالبی که api منتشر می‌کند در همین رابط تصویر دارد", () => {
    const slugs = readdirSync("../api/templates").map((name) => name.replace(/\.json$/, ""));
    expect(slugs.length).toBeGreaterThan(0);
    expect(slugs.filter((slug) => templateThumbnail(slug) === undefined)).toEqual([]);
  });

  it("قالبی که این نسخه‌ی رابط نمی‌شناسد تصویر ندارد، نه تصویرِ شکسته", () => {
    expect(templateThumbnail("not-in-this-build")).toBeUndefined();
  });
});
