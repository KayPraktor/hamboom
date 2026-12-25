import type { CreateCommentThreadBody } from "@hamboom/shared-types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { api } from "../api/client.ts";
import { useMarkMentionsRead } from "../mentions/mentions-queries.ts";

/** گفت‌وگوهای بورد ([ADR-078](../../../../ARCHITECTURE_DECISIONS.md#adr-078)): فقط از `apps/api`، هرگز از سندِ بورد. */

export const threadsKey = (boardId: string) => ["board-threads", boardId] as const;

export function useBoardThreads(boardId: string) {
  return useQuery({
    queryKey: threadsKey(boardId),
    queryFn: () => api.comments.threads(boardId),
    select: (data) => data.threads,
  });
}

export function useMentionable(boardId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["board-mentionable", boardId],
    queryFn: () => api.comments.mentionable(boardId),
    select: (data) => data.users,
    enabled,
  });
}

/** هر کار بعد از موفقیت همکارها را باخبر می‌کند و تا رسیدنِ فهرستِ تازه «در حالِ انجام» می‌مانَد. */
export function useCommentActions(boardId: string, onWrote: () => void) {
  const qc = useQueryClient();
  const run = async <T>(work: Promise<T>): Promise<T> => {
    try {
      const result = await work;
      onWrote();
      return result;
    } finally {
      // شکست هم معمولاً یعنی چیزی که روی صفحه است کهنه بوده (حل‌شده یا حذف‌شده به دستِ همکار).
      await qc.invalidateQueries({ queryKey: threadsKey(boardId) });
    }
  };
  return {
    create: (body: CreateCommentThreadBody) => run(api.comments.create(boardId, body)),
    reply: (threadId: string, body: string) => run(api.comments.reply(threadId, { body })),
    edit: (commentId: string, body: string) => run(api.comments.edit(commentId, { body })),
    remove: (commentId: string) => run(api.comments.remove(commentId)),
    setResolved: (threadId: string, resolved: boolean) =>
      run(resolved ? api.comments.resolve(threadId) : api.comments.unresolve(threadId)),
  };
}

/** گفت‌وگویی که جلوی چشمِ کاربر باز است منشنِ نخوانده ندارد؛ منشنی که همان‌جا برسد هم. */
export function useReadMentions(threadId: string | undefined, mentionCount: number): void {
  const { mutate } = useMarkMentionsRead();
  useEffect(() => {
    if (threadId !== undefined && mentionCount > 0) mutate({ threadId });
  }, [threadId, mentionCount, mutate]);
}
