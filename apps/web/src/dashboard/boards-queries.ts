import type { BoardSummary, CreateBoardBody, Template } from "@hamboom/shared-types";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "../api/client.ts";
import { boardPreviewKey, readBoardPreview } from "../board/board-previews.ts";

/** فیلترهای فهرستِ بورد — همان‌هایی که `GET /boards` می‌پذیرد. */
export interface BoardsFilter {
  q?: string;
  favorite?: boolean;
  folderId?: string;
  /** `true` → سطلِ بازیافت (بوردهای حذف‌شده)، به‌جای بوردهای زنده. */
  trashed?: boolean;
}

const boardsKey = (filter: BoardsFilter) => ["boards", filter] as const;

export function useBoards(filter: BoardsFilter) {
  return useInfiniteQuery({
    queryKey: boardsKey(filter),
    queryFn: ({ pageParam }) => api.boards.list({ ...filter, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    select: (data): BoardSummary[] => data.pages.flatMap((page) => page.boards),
    // ★ ترتیبِ فهرست با هر کاری روی هر بورد عوض می‌شود، و کسی که از بورد برمی‌گردد همان لحظه انتظارش را دارد: کشِ
    //   نیم‌دقیقه‌ایِ اپ فقط تا رسیدنِ پاسخِ تازه نشان داده می‌شود.
    staleTime: 0,
  });
}

/**
 * «بیشتر». ★ اول همان صفحه‌ها تازه می‌شوند: بوردی که همکار همین حالا رویش کار کرده از صفحه‌ی بعد به بالای فهرست
 * رفته، و بی این نه در صفحه‌های کهنه‌ی روی نمایشگر بود و نه در صفحه‌ی بعد.
 */
export function useMoreBoards({
  refetch,
  fetchNextPage,
}: Pick<ReturnType<typeof useBoards>, "refetch" | "fetchNextPage">) {
  return useMutation({
    mutationFn: async () => {
      const { isError } = await refetch();
      if (!isError) await fetchNextPage();
    },
  });
}

/** تصویرِ کوچکِ بورد از انبارِ همین دستگاه؛ صفحه‌ی بورد هر بار که تازه‌اش می‌کند همین کش را هم باطل می‌کند. */
export function useBoardPreview(userId: string | undefined, boardId: string) {
  return useQuery({
    queryKey: boardPreviewKey(userId ?? "", boardId),
    queryFn: () => (userId ? readBoardPreview(userId, boardId) : null),
    networkMode: "always",
  });
}

/** قالب‌ها فقط با استقرار عوض می‌شوند؛ باز و بسته‌شدنِ گالری نباید هر بار بپرسد. */
export function useTemplates() {
  return useQuery({
    queryKey: ["templates"],
    queryFn: () => api.templates.list(),
    select: (data): Template[] => data.templates,
    staleTime: 5 * 60_000,
  });
}

/** بوردِ نو: خالی، یا از یک قالب (نامش را هم از همان می‌گیرد). بدونِ `teamId` در فضای شخصی ساخته می‌شود. */
export function useCreateBoard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Pick<CreateBoardBody, "teamId" | "templateId">) => api.boards.create(body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["boards"] });
    },
  });
}

/** کپیِ کاملِ بورد در همان تیم و فولدر (editor+ — api گیت می‌کند). */
export function useDuplicateBoard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.boards.duplicate(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["boards"] });
    },
  });
}

export function useToggleFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isFavorite }: { id: string; isFavorite: boolean }) =>
      isFavorite ? api.boards.unfavorite(id) : api.boards.favorite(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["boards"] });
    },
  });
}

/** انتقال به سطلِ بازیافت (حذفِ نرم؛ فقط مالک — api گیت می‌کند). */
export function useTrashBoard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.boards.remove(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["boards"] });
    },
  });
}

/** بازیابی از سطل (فقط مالک). */
export function useRestoreBoard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.boards.restore(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["boards"] });
    },
  });
}

/** تغییرِ نامِ بورد (editor+ — api گیت می‌کند). */
export function useRenameBoard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) => api.boards.update(id, { title }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["boards"] });
      void qc.invalidateQueries({ queryKey: ["board"] }); // کشِ boards.get پوسته‌ی بورد
    },
  });
}

/** جابه‌جاییِ بورد به یک فولدر، یا `null` برای خروج از فولدر. */
export function useMoveBoard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, folderId }: { id: string; folderId: string | null }) =>
      api.boards.update(id, { folderId }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["boards"] });
      void qc.invalidateQueries({ queryKey: ["board"] }); // کشِ boards.get منوی جابه‌جایی
    },
  });
}
