import type { EphemeralPayload, PeerState } from "@hamboom/canvas-core/sync";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { COMMENT_REFRESH_MS, createCommentNews } from "./comment-news.ts";

const peer = (clientId: number, ephemeral: EphemeralPayload | null): PeerState => ({
  clientId,
  user: { id: String(clientId), displayName: "همکار", color: "#000", avatarUrl: null },
  pointer: null,
  selectedIds: [],
  viewport: null,
  activeTool: null,
  ephemeral,
});
/** هر پیامِ شبکه یک شیءِ تازه است. */
const news = (): EphemeralPayload => ({ kind: "comments-changed" });

const CONNECTED = { status: "connected", peers: 1 } as const;
const RECONNECTING = { status: "reconnecting", attempt: 1, nextRetryMs: 1000 } as const;

const refresh = vi.fn();
const announce = vi.fn();

describe("createCommentNews", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    refresh.mockClear();
    announce.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it("★ خبرِ همتا ⇒ یک بار خواندن؛ دیدنِ دوباره‌ی همان خبر چیزی نمی‌خوانَد", () => {
    const watcher = createCommentNews({ refresh, announce });
    const message = news();
    watcher.peers([peer(1, message)]);
    expect(refresh).toHaveBeenCalledTimes(1);

    // حرکتِ مکان‌نما هم همین فهرست را دوباره می‌دهد، با همان شیء.
    vi.advanceTimersByTime(COMMENT_REFRESH_MS * 2);
    watcher.peers([peer(1, message), peer(2, null)]);
    expect(refresh).toHaveBeenCalledTimes(1);

    watcher.peers([peer(1, news())]);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("خط‌کشیدن و لیزر خبرِ کامنت نیست", () => {
    const watcher = createCommentNews({ refresh, announce });
    watcher.peers([peer(1, { kind: "laser", points: [] })]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("★ رگبارِ خبر ⇒ یک خواندنِ فوری و یکی در پایان، نه یکی به‌ازای هر خبر", () => {
    const watcher = createCommentNews({ refresh, announce });
    for (let i = 0; i < 20; i++) watcher.peers([peer(1, news())]);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(COMMENT_REFRESH_MS);
    expect(refresh).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(COMMENT_REFRESH_MS * 5);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("★ بعد از وصل‌شدنِ دوباره می‌خوانَد، چون خبرِ زمانِ قطعی هرگز نمی‌رسد", () => {
    const watcher = createCommentNews({ refresh, announce });
    watcher.connection(CONNECTED);
    vi.advanceTimersByTime(COMMENT_REFRESH_MS);
    refresh.mockClear();

    // عوض‌شدنِ تعدادِ همکارها وصل‌شدنِ دوباره نیست.
    watcher.connection({ status: "connected", peers: 2 });
    expect(refresh).not.toHaveBeenCalled();

    watcher.connection(RECONNECTING);
    watcher.connection(CONNECTED);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("★ کامنتِ خودم را فوری خبر می‌دهد، و اگر قطع بودم بعد از وصل‌شدن", () => {
    const watcher = createCommentNews({ refresh, announce });
    watcher.connection(CONNECTED);
    watcher.wrote();
    expect(announce).toHaveBeenCalledTimes(1);

    watcher.connection(RECONNECTING);
    watcher.wrote();
    watcher.wrote();
    expect(announce).toHaveBeenCalledTimes(1);
    watcher.connection(CONNECTED);
    expect(announce).toHaveBeenCalledTimes(2);
    watcher.connection({ status: "connected", peers: 5 });
    expect(announce).toHaveBeenCalledTimes(2);
  });

  it("بعد از بسته‌شدنِ بورد خواندنِ عقب‌افتاده انجام نمی‌شود", () => {
    const watcher = createCommentNews({ refresh, announce });
    watcher.peers([peer(1, news())]);
    watcher.peers([peer(1, news())]);
    watcher.dispose();
    vi.advanceTimersByTime(COMMENT_REFRESH_MS * 2);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
