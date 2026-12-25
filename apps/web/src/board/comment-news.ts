import type { ConnectionState, PeerState } from "@hamboom/canvas-core/sync";

/**
 * خبرِ زنده‌ی کامنت بینِ همکارها ([ADR-074](../../../../ARCHITECTURE_DECISIONS.md#adr-074)).
 *
 * خبر فقط می‌گوید «چیزی عوض شد»؛ خودِ گفت‌وگوها همیشه از سرور خوانده می‌شود. پس خبرِ گم‌شده چیزی را خراب نمی‌کند، فقط دیر می‌رسانَد،
 * و بعد از هر اتصالِ دوباره یک بار از نو می‌خوانیم.
 *
 * ⚠️ فاصله‌ی خواندن‌ها کوتاه‌تر از این نشود: سقفِ api برای هر IP صد درخواست در دقیقه است و یک دفتر معمولاً با یک IP بیرون می‌آید.
 */
export const COMMENT_REFRESH_MS = 5_000;

export interface CommentNews {
  /** از خودِ `applyPeers` صدا زده شود، نه از یک افکت: دو خبرِ پشتِ‌سرهم در یک رندر جمع می‌شوند. */
  peers(peers: readonly PeerState[]): void;
  connection(state: ConnectionState): void;
  /** کامنتی از همین تب نوشته، ویرایش، حذف یا حل شد. */
  wrote(): void;
  dispose(): void;
}

export function createCommentNews({
  refresh,
  announce,
}: {
  refresh: () => void;
  announce: () => void;
}): CommentNews {
  let seen = new Map<number, PeerState["ephemeral"]>();
  let connected = false;
  let unannounced = false;
  let cooldown: ReturnType<typeof setTimeout> | null = null;
  let waiting = false;

  const requestRefresh = (): void => {
    if (cooldown !== null) {
      waiting = true;
      return;
    }
    refresh();
    cooldown = setTimeout(() => {
      cooldown = null;
      if (!waiting) return;
      waiting = false;
      requestRefresh();
    }, COMMENT_REFRESH_MS);
  };

  return {
    peers(peers) {
      // هر پیام یک شیءِ تازه است؛ فهرستی که به دلیلِ دیگری (حرکتِ مکان‌نما) دوباره بیاید همان شیء را دارد.
      const isNew = peers.some(
        ({ clientId, ephemeral }) =>
          ephemeral?.kind === "comments-changed" && seen.get(clientId) !== ephemeral,
      );
      seen = new Map(peers.map(({ clientId, ephemeral }) => [clientId, ephemeral]));
      if (isNew) requestRefresh();
    },
    connection(state) {
      const wasConnected = connected;
      connected = state.status === "connected";
      if (!connected || wasConnected) return;
      requestRefresh();
      if (unannounced) announce();
      unannounced = false;
    },
    wrote() {
      if (connected) announce();
      else unannounced = true;
    },
    dispose() {
      if (cooldown !== null) clearTimeout(cooldown);
      cooldown = null;
      waiting = false;
    },
  };
}
