import { SdkError } from "@hamboom/sdk";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useBoard } from "./use-board.ts";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../api/client.ts", () => ({ api: { boards: { get } } }));

const denied = new SdkError(403, "FORBIDDEN", "به این بورد دسترسی ندارید.");
const gone = new SdkError(404, "NOT_FOUND", "بورد پیدا نشد.");
const down = new SdkError(503, "INTERNAL", "سرور در دسترس نیست.");

/** همان پیش‌فرض‌های `main.tsx`، فقط بدونِ صبر بینِ دو تلاش. `seen` هر چیزی است که صفحه یک بار نشان داده. */
function openBoard() {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: 1, retryDelay: 0 } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const seen: string[] = [];
  const { result } = renderHook(
    () => {
      const opened = useBoard("b1");
      if (seen.at(-1) !== opened.board.status) seen.push(opened.board.status);
      return opened;
    },
    { wrapper },
  );
  const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
  return { result, seen, settle };
}

describe("بازکردنِ بورد", () => {
  beforeEach(() => {
    get.mockReset();
  });

  it("بوردی که از اول اجازه نداشت: با هر بار ردِ توکن همان‌جا می‌مانَد و دوباره نمی‌پرسد", async () => {
    get.mockRejectedValue(denied);
    const { result, seen, settle } = openBoard();
    await waitFor(() => expect(result.current.refused).toBe(true));

    for (let attempt = 0; attempt < 3; attempt += 1) {
      act(() => result.current.recheck(denied));
      await settle();
    }

    expect(seen).toEqual(["pending", "error"]);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("بوردی که باز بود و اجازه‌اش برداشته شد: ردِ توکن صفحه را می‌بندد", async () => {
    get.mockResolvedValueOnce({ id: "b1" }).mockRejectedValue(gone);
    const { result, seen, settle } = openBoard();
    await waitFor(() => expect(result.current.board.data).toBeDefined());
    expect(result.current.refused).toBe(false);

    act(() => result.current.recheck(denied));
    await waitFor(() => expect(result.current.refused).toBe(true));
    act(() => result.current.recheck(gone));
    await settle();

    expect(seen).toEqual(["pending", "success", "error"]);
  });

  it("قطعیِ گذرا کسی را بیرون نمی‌اندازد: نه هنگامِ بازکردن، نه بعدش", async () => {
    get.mockRejectedValueOnce(down).mockResolvedValue({ id: "b1" });
    const { result, seen, settle } = openBoard();
    await waitFor(() => expect(result.current.board.data).toBeDefined());

    act(() => result.current.recheck(down));
    act(() => result.current.recheck(new TypeError("Failed to fetch")));
    await settle();

    expect(seen).toEqual(["pending", "success"]);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("خطای سرور «اجازه ندارد» نیست", async () => {
    get.mockRejectedValue(down);
    const { result } = openBoard();
    await waitFor(() => expect(result.current.board.isError).toBe(true));
    expect(result.current.refused).toBe(false);
  });
});
