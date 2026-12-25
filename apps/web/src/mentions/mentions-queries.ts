import type { ReadMentionsBody } from "@hamboom/shared-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "../api/client.ts";

const mentionsKey = ["mentions"] as const;

/** هر دقیقه یک بار، و فقط در تبی که جلوی چشم است؛ همه‌ی مصرف‌کننده‌های یک صفحه همین یک درخواست را دارند. */
export function useMyMentions() {
  return useQuery({
    queryKey: mentionsKey,
    queryFn: () => api.comments.myMentions(),
    refetchInterval: 60_000,
  });
}

/** `{}` یعنی همه. */
export function useMarkMentionsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ReadMentionsBody) => api.comments.markMentionsRead(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: mentionsKey }),
  });
}
