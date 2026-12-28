import { SdkError } from "@hamboom/sdk";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setSessionEndedHandler } from "../api/client.ts";
import { useSession } from "./session-context.ts";
import { SessionProvider } from "./session.tsx";

const { api, clearBoardPreviews } = vi.hoisted(() => ({
  clearBoardPreviews: vi.fn(),
  api: { auth: { refresh: vi.fn(), logout: vi.fn() }, me: { get: vi.fn() } },
}));
vi.mock("../api/client.ts", () => ({ api, setSessionEndedHandler: vi.fn() }));
vi.mock("../board/board-previews.ts", () => ({ clearBoardPreviews }));

function SignOut() {
  const { signOut } = useSession();
  return <button onClick={() => void signOut()}>خروج</button>;
}

/** تبِ دیگرِ همین مرورگر؛ خبرش آخرین قدمِ خروج پیش از ترکِ صفحه است. */
let otherTab: BroadcastChannel;
const told = vi.fn();

describe("خروج", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // jsdom رفتن به صفحه‌ی دیگر را بلد نیست و به‌جایش خطا چاپ می‌کند.
    vi.spyOn(console, "error").mockImplementation(() => {});
    api.auth.refresh.mockResolvedValue(false);
    otherTab = new BroadcastChannel("hamboom:signed-out");
    otherTab.onmessage = told;
  });
  afterEach(() => {
    otherTab.close();
    vi.restoreAllMocks();
  });

  const signOut = async () => {
    render(
      <SessionProvider>
        <SignOut />
      </SessionProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "خروج" }));
  };

  it("تصویرِ بوردها از این دستگاه پاک می‌شود، بعد از بسته‌شدنِ نشست", async () => {
    clearBoardPreviews.mockResolvedValue(undefined);
    await signOut();
    await vi.waitFor(() => expect(told).toHaveBeenCalled());
    expect(clearBoardPreviews).toHaveBeenCalledOnce();
    expect(clearBoardPreviews.mock.invocationCallOrder[0]!).toBeGreaterThan(
      api.auth.logout.mock.invocationCallOrder[0]!,
    );
  });

  it("انباری که جواب نمی‌دهد کاربر را در صفحه نگه نمی‌دارد", async () => {
    clearBoardPreviews.mockReturnValue(new Promise(() => undefined));
    await signOut();
    await vi.waitFor(() => expect(told).toHaveBeenCalled(), { timeout: 3_000 });
  });
});

describe("قطعی هنگامِ باز شدنِ صفحه", () => {
  const lost = new TypeError("Failed to fetch");
  /** هر وضعیتی که کاربر دیده، به ترتیب. پرشِ یک‌لحظه‌ای به «anonymous» هم یعنی رفتن به صفحه‌ی ورود. */
  let seen: string[] = [];

  function Probe() {
    const { status, retry, establish } = useSession();
    if (seen.at(-1) !== status) seen.push(status);
    return (
      <>
        <button onClick={retry}>دوباره</button>
        <button onClick={() => void establish()}>ورودِ تازه</button>
      </>
    );
  }

  const open = async (ms = 0) => {
    render(
      <StrictMode>
        <SessionProvider>
          <Probe />
        </SessionProvider>
      </StrictMode>,
    );
    await pass(ms);
  };
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const press = async (name: string) => {
    fireEvent.click(screen.getByRole("button", { name }));
    await pass(0);
  };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    seen = [];
    api.me.get.mockResolvedValue({ user: { id: "u1" }, teams: [] });
  });
  afterEach(() => vi.useRealTimers());

  it("★★ قطعیِ کوتاه اصلاً دیده نمی‌شود: خودش دوباره امتحان می‌کند و کاربر وارد می‌ماند", async () => {
    api.auth.refresh
      .mockRejectedValueOnce(lost)
      .mockRejectedValueOnce(new SdkError(502, "INTERNAL", "Bad Gateway"))
      .mockResolvedValue(true);
    await open(10_000);
    expect(seen).toEqual(["loading", "authenticated"]);
  });

  it("★★ قطعیِ طولانی «اتصال نیست» است، نه خروج؛ و امتحان‌کردن بی‌پایان نیست", async () => {
    api.auth.refresh.mockRejectedValue(lost);
    await open(60_000);
    expect(seen).toEqual(["loading", "offline"]);
    expect(api.auth.refresh).toHaveBeenCalledTimes(4);
  });

  it("با «دوباره تلاش کن» یا برگشتنِ اینترنت از همان‌جا ادامه می‌دهد", async () => {
    for (const again of [
      () => press("دوباره"),
      () => act(() => void window.dispatchEvent(new Event("online"))),
    ]) {
      seen = [];
      api.auth.refresh.mockRejectedValue(lost);
      await open(60_000);
      api.auth.refresh.mockResolvedValue(true);
      await again();
      await pass(0);
      expect(seen).toEqual(["loading", "offline", "loading", "authenticated"]);
      cleanup();
    }
  });

  it("نشست برگشت و فقط گرفتنِ نام و تیم‌ها قطع شد: همان را دوباره می‌گیرد، بدونِ چرخشِ دوباره‌ی کوکی", async () => {
    api.auth.refresh.mockResolvedValue(true);
    api.me.get.mockRejectedValueOnce(lost);
    await open(10_000);
    expect(seen).toEqual(["loading", "authenticated"]);
    expect(api.auth.refresh).toHaveBeenCalledOnce();
  });

  it("★ جوابِ سرور جواب است: نشستِ تمام‌شده یا کاربرِ حذف‌شده به صفحه‌ی ورود می‌رود، بی‌معطلی", async () => {
    api.auth.refresh.mockResolvedValue(false);
    await open();
    expect(seen).toEqual(["loading", "anonymous"]);
    expect(api.auth.refresh).toHaveBeenCalledOnce();

    seen = [];
    cleanup();
    api.auth.refresh.mockResolvedValue(true);
    api.me.get.mockRejectedValue(new SdkError(404, "USER_NOT_FOUND", "کاربر یافت نشد."));
    await open();
    expect(seen).toEqual(["loading", "anonymous"]);
  });

  it("وقتی بعد از قطعی سرور «معلق» می‌گوید، همان گفته می‌شود", async () => {
    let ended: (reason?: { code: string }) => void = () => undefined;
    vi.mocked(setSessionEndedHandler).mockImplementation((handler) => {
      if (handler) ended = handler;
    });
    api.auth.refresh.mockRejectedValueOnce(lost).mockImplementation(async () => {
      ended({ code: "USER_SUSPENDED" });
      return false;
    });
    await open(10_000);
    expect(seen.at(-1)).toBe("suspended");
  });

  it("کسی که در این فاصله وارد شده با تمام‌شدنِ تلاش‌ها بیرون انداخته نمی‌شود", async () => {
    api.auth.refresh.mockRejectedValue(lost);
    await open();
    await press("ورودِ تازه");
    await pass(60_000);
    expect(seen).toEqual(["loading", "authenticated"]);
  });
});
