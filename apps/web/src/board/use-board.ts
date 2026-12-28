import { SdkError } from "@hamboom/sdk";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { api } from "../api/client.ts";

/** جوابِ قطعی: این کاربر اجازه ندارد یا بورد دیگر نیست. خطای شبکه و سرور این نیست، چون ممکن است گذرا باشد. */
const isRefusal = (error: unknown): boolean =>
  error instanceof SdkError && (error.status === 403 || error.status === 404);

/** خودِ بورد (عنوان، تیم، نقشِ من) و این‌که اصلاً اجازه‌ی دیدنش هست یا نه. */
export function useBoard(boardId: string) {
  const client = useQueryClient();
  const board = useQuery({
    queryKey: ["board", boardId],
    queryFn: () => api.boards.get(boardId),
    // همان یک تلاشِ دوباره‌ی پیش‌فرض، ولی نه برای «اجازه نداری»: کاربر آن یک ثانیه بوردِ خالی می‌دید.
    retry: (failures, error) => failures < 1 && !isRefusal(error),
  });

  /**
   * اتصالِ زنده توکن نگرفت. سوکتِ باز خودش بسته نمی‌شود (ADR-038)، پس اگر جواب «اجازه نداری» بود از خودِ بورد دوباره می‌پرسیم.
   *
   * ⚠️ فقط برای بوردی که **باز شده**. پرس‌وجوی بی‌داده با باطل‌شدن از «خطا» به «در حالِ خواندن» برمی‌گردد؛ بوم دوباره ساخته می‌شد، دوباره
   * توکن می‌خواست، و صفحه تا ابد بینِ بوردِ خالی و «در دسترس نیست» می‌پرید.
   */
  const recheck = useCallback(
    (error: unknown) => {
      const queryKey = ["board", boardId];
      if (isRefusal(error) && client.getQueryData(queryKey) !== undefined)
        void client.invalidateQueries({ queryKey });
    },
    [client, boardId],
  );

  return { board, refused: isRefusal(board.error), recheck };
}
