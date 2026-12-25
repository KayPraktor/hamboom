import { formatNumber } from "@hamboom/i18n";
import type { CommentAnchor, CommentThread } from "@hamboom/shared-types";
import { useSyncExternalStore } from "react";

import { type AnchorElement, anchorPoint, elementsById } from "./comment-anchor.ts";
import { colorForId, textColorForId } from "./presence-color.ts";
import type { SceneSignal } from "./scene-signal.ts";

export interface CommentPinsProps {
  threads: readonly CommentThread[];
  openId: string | null;
  /** جای کامنتی که هنوز فرستاده نشده. */
  draft: CommentAnchor | null;
  showResolved: boolean;
  scene: SceneSignal;
  /** با حذف‌شده‌ها، چون سنجاقِ عنصرِ حذف‌شده هم جایش را از خودِ آن می‌گیرد. */
  getElements: () => readonly AnchorElement[];
  /** نقطه‌ی صحنه ⇒ پیکسلِ همین لایه؛ با هر جابه‌جاییِ نما تابعِ تازه می‌آید. */
  project: (sceneX: number, sceneY: number) => { x: number; y: number };
  paneSize: () => { width: number; height: number };
  onOpen: (threadId: string) => void;
}

/**
 * سنجاق‌های کامنت روی بوم. مثلِ `PeerCursors` لایه چپ‌به‌راست است و جایش با `transform`: مختصاتِ بوم آینه نمی‌شود (استثنای P6).
 */
export function CommentPins({
  threads,
  openId,
  draft,
  showResolved,
  scene,
  getElements,
  project,
  paneSize,
  onOpen,
}: CommentPinsProps) {
  useSyncExternalStore(scene.subscribe, scene.version);

  const elements = elementsById(getElements());
  const { width, height } = paneSize();
  /** `null` یعنی بیرون از دید؛ دکمه‌ی نادیدنی نمی‌سازیم، چون فوکوسش لایه را اسکرول می‌کند. */
  const place = (anchor: CommentAnchor): string | null => {
    const point = anchorPoint(anchor, elements);
    const { x, y } = project(point.x, point.y);
    return x >= 0 && x <= width && y >= 0 && y <= height ? `translate(${x}px, ${y}px)` : null;
  };
  const draftPlace = draft === null ? null : place(draft);

  return (
    <div className="comment-pins">
      {threads.map((thread) => {
        const isOpen = thread.id === openId;
        const isResolved = thread.resolvedAt !== null;
        if (isResolved && !showResolved && !isOpen) return null;
        const transform = place(thread.anchor);
        if (transform === null) return null;
        const { displayName, id } = thread.createdBy;
        const count = formatNumber(thread.comments.length);
        return (
          <button
            key={thread.id}
            type="button"
            className={`comment-pin${isOpen ? " is-open" : ""}${isResolved ? " is-resolved" : ""}`}
            style={
              isResolved
                ? { transform }
                : { transform, background: colorForId(id), color: textColorForId(id) }
            }
            aria-label={`گفت‌وگوی ${displayName}، ${count} پیام${isResolved ? "، حل‌شده" : ""}`}
            aria-expanded={isOpen}
            title={displayName}
            onClick={() => onOpen(thread.id)}
          >
            {isResolved ? "✓" : count}
          </button>
        );
      })}
      {draftPlace !== null && (
        <span className="comment-pin is-open is-draft" style={{ transform: draftPlace }}>
          +
        </span>
      )}
    </div>
  );
}
