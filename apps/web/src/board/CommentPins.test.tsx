import type { CommentAnchor, CommentThread } from "@hamboom/shared-types";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { AnchorElement } from "./comment-anchor.ts";
import { CommentPins, type CommentPinsProps } from "./CommentPins.tsx";
import { createSceneSignal } from "./scene-signal.ts";

const sara = { id: "u1", displayName: "سارا", avatarUrl: null, color: "#6965db" };
const message = { mentions: [], createdAt: "2026-12-24T09:30:00.000Z", editedAt: null };

const thread = (id: string, over: Partial<CommentThread> = {}): CommentThread => ({
  id,
  boardId: "b1",
  anchor: { kind: "point", x: 10, y: 20 },
  createdBy: sara,
  createdAt: "2026-12-24T09:30:00.000Z",
  resolvedAt: null,
  resolvedBy: null,
  comments: [{ ...message, id: `${id}-1`, threadId: id, author: sara, body: "سلام" }],
  ...over,
});
const onNote: CommentAnchor = {
  kind: "element",
  elementId: "note",
  relX: 0.5,
  relY: 0.5,
  x: 60,
  y: 60,
};
const note = (x: number, isDeleted = false): AnchorElement => ({
  id: "note",
  type: "rectangle",
  x,
  y: 10,
  width: 100,
  height: 100,
  angle: 0,
  isDeleted,
});

function renderPins(over: Partial<CommentPinsProps> = {}) {
  const onOpen = vi.fn();
  render(
    <CommentPins
      threads={[]}
      openId={null}
      draft={null}
      showResolved={false}
      scene={createSceneSignal()}
      getElements={() => []}
      project={(x, y) => ({ x, y })}
      paneSize={() => ({ width: 500, height: 500 })}
      onOpen={onOpen}
      {...over}
    />,
  );
  return { onOpen, user: userEvent.setup() };
}

describe("سنجاق‌های کامنت", () => {
  it("هر گفت‌وگو یک دکمه با نامِ نویسنده و شمارِ پیام؛ کلیک بازش می‌کند", async () => {
    const { onOpen, user } = renderPins({ threads: [thread("t1"), thread("t2")] });
    const pins = screen.getAllByRole("button", { name: "گفت‌وگوی سارا، ۱ پیام" });
    expect(pins).toHaveLength(2);
    expect(pins[0]).toHaveStyle({ transform: "translate(10px, 20px)" });
    await user.click(pins[1]!);
    expect(onOpen).toHaveBeenCalledExactlyOnceWith("t2");
  });

  it("★ عنصر که جابه‌جا شد سنجاق دنبالش می‌رود، بدونِ اینکه گفت‌وگو دوباره خوانده شود", () => {
    const scene = createSceneSignal();
    let elements = [note(10)];
    renderPins({ threads: [thread("t1", { anchor: onNote })], scene, getElements: () => elements });
    const pin = screen.getByRole("button");
    expect(pin).toHaveStyle({ transform: "translate(60px, 60px)" });

    elements = [note(210)];
    act(() => scene.notify());
    expect(pin).toHaveStyle({ transform: "translate(260px, 60px)" });

    // حذف شد ⇒ همان‌جا می‌مانَد.
    elements = [note(210, true)];
    act(() => scene.notify());
    expect(pin).toHaveStyle({ transform: "translate(260px, 60px)" });
  });

  it("★ حل‌شده پنهان است، مگر روشنش کنند یا همان باز باشد", () => {
    const resolved = thread("t1", { resolvedAt: "2026-12-24T10:00:00.000Z", resolvedBy: sara });
    renderPins({ threads: [resolved] });
    expect(screen.queryByRole("button")).toBeNull();
    renderPins({ threads: [resolved], showResolved: true });
    expect(screen.getByRole("button", { name: "گفت‌وگوی سارا، ۱ پیام، حل‌شده" })).toBeVisible();
  });

  it("گفت‌وگوی حل‌شده‌ای که باز است سنجاق دارد", () => {
    renderPins({
      threads: [thread("t1", { resolvedAt: "2026-12-24T10:00:00.000Z" })],
      openId: "t1",
    });
    expect(screen.getByRole("button")).toHaveAttribute("aria-expanded", "true");
  });

  it("سنجاقِ بیرون از دید ساخته نمی‌شود، تا فوکوسِ صفحه‌کلید لایه را جابه‌جا نکند", () => {
    renderPins({ threads: [thread("t1", { anchor: { kind: "point", x: 900, y: 20 } })] });
    expect(screen.queryByRole("button")).toBeNull();
  });
});
