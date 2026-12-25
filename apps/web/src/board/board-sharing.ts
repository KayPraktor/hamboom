import type {
  AddBoardMemberBody,
  AssignableBoardRole,
  BoardAccessMode,
  BoardRole,
  PutAccessBody,
} from "@hamboom/shared-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "../api/client.ts";

/** ترتیبِ نمایش: از بسته‌ترین به بازترین. */
export const ACCESS_MODES: readonly { mode: BoardAccessMode; label: string; hint: string }[] = [
  {
    mode: "private",
    label: "خصوصی",
    hint: "فقط خودت و کسانی که پایین با نام اضافه کرده‌ای.",
  },
  {
    mode: "team",
    label: "اعضای تیم",
    hint: "عضوهای تیم ویرایش می‌کنند و مهمان‌های تیم فقط می‌بینند.",
  },
  {
    mode: "link_view",
    label: "هر کس لینک دارد، می‌بیند",
    hint: "هر کس لینک را باز کند و وارد هم‌بوم شود، بورد را فقط می‌بیند.",
  },
  {
    mode: "link_comment",
    label: "هر کس لینک دارد، کامنت می‌گذارد",
    hint: "هر کس لینک را باز کند و وارد هم‌بوم شود، می‌بیند و کامنت می‌گذارد، ولی بورد را عوض نمی‌کند.",
  },
  {
    mode: "link_edit",
    label: "هر کس لینک دارد، ویرایش می‌کند",
    hint: "هر کس لینک را باز کند و وارد هم‌بوم شود، می‌تواند همه‌چیز را عوض کند.",
  },
];

export const isLinkMode = (mode: BoardAccessMode): boolean => mode.startsWith("link_");

export const BOARD_ROLE_FA: Record<BoardRole, string> = {
  owner: "مالک",
  editor: "ویرایشگر",
  commenter: "کامنت‌گذار",
  viewer: "بیننده",
};
export const SHARE_ROLES: readonly AssignableBoardRole[] = ["viewer", "commenter", "editor"];

/** توکن بعد از `#`؛ دلیلش در [`SharedLinkPage`](./SharedLinkPage.tsx). */
export const sharedLinkUrl = (linkToken: string): string =>
  `${window.location.origin}/s#${linkToken}`;

const accessKey = (boardId: string) => ["board-access", boardId] as const;

export function useBoardAccess(boardId: string) {
  return useQuery({ queryKey: accessKey(boardId), queryFn: () => api.boards.access(boardId) });
}

/** هر چهار کار بعد از پایان (چه موفق چه ناموفق) وضعیتِ واقعیِ سرور را از نو می‌خوانند. */
export function useSharingActions(boardId: string) {
  const qc = useQueryClient();
  const onSettled = () => qc.invalidateQueries({ queryKey: accessKey(boardId) });
  return {
    setAccess: useMutation({
      mutationFn: (body: PutAccessBody) => api.boards.setAccess(boardId, body),
      onSettled,
    }),
    addMember: useMutation({
      mutationFn: (body: AddBoardMemberBody) => api.boards.addMember(boardId, body),
      onSettled,
    }),
    setRole: useMutation({
      mutationFn: ({ userId, role }: AddBoardMemberBody) =>
        api.boards.setMemberRole(boardId, userId, { role }),
      onSettled,
    }),
    removeMember: useMutation({
      mutationFn: (userId: string) => api.boards.removeMember(boardId, userId),
      onSettled,
    }),
  };
}
