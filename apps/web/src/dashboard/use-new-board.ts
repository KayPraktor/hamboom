import { useState } from "react";

import { useSession } from "../auth/session-context.ts";
import { useCreateBoard, useTemplates } from "./boards-queries.ts";

/** ساختنِ بوردِ نو از هر جای صفحه‌ی اول: قالب‌ها، فضایی که بورد در آن می‌نشیند، و خودِ ساختن. */
export function useNewBoard(onCreated: (boardId: string) => void, initialTeamId = "") {
  const { teams } = useSession();
  const templates = useTemplates();
  const create = useCreateBoard();
  /** خالی یعنی هنوز انتخاب نشده؛ api خودش فضای شخصی را می‌گیرد. */
  const [teamId, setTeamId] = useState(initialTeamId);

  const start = (templateId?: string): void => {
    create.mutate(
      { ...(templateId && { templateId }), ...(teamId && { teamId }) },
      { onSuccess: (board) => onCreated(board.id) },
    );
  };

  return { teams, teamId, setTeamId, templates, create, start };
}

export type NewBoard = ReturnType<typeof useNewBoard>;
