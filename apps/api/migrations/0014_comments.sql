-- 0014_comments.sql — کامنت، منشن و لینکِ «کامنت بگذارد» (ماژول M7، فاز ۶، ADR-074 و ADR-078).
--
-- ★ `comment_threads` و `comments` از `0001` هستند و تا امروز هیچ نویسنده‌ای نداشته‌اند، پس تغییرِ شکلشان داده‌ای را جابه‌جا نمی‌کند.
--   اگر جایی ردیف باشد، `SET NOT NULL` و CHECKها همین‌جا صریح می‌شکنند.

ALTER TABLE boards
  DROP CONSTRAINT boards_access_mode_check,
  ADD CONSTRAINT boards_access_mode_check
    CHECK (access_mode IN ('private', 'team', 'link_view', 'link_comment', 'link_edit'));

-- ═══ سنجاق ═══════════════════════════════════════════════════════════════════
--
-- جای مطلق همیشه هست (عنصر که حذف شود، گفت‌وگو نباید گم شود)؛ جای نسبی فقط برای سنجاقِ چسبیده.

ALTER TABLE comment_threads
  ALTER COLUMN anchor_x SET NOT NULL,
  ALTER COLUMN anchor_y SET NOT NULL,
  ADD COLUMN anchor_rel_x double precision,
  ADD COLUMN anchor_rel_y double precision,
  ADD CONSTRAINT comment_threads_anchor_ck CHECK (
    (anchor_kind = 'point'   AND num_nonnulls(element_id, anchor_rel_x, anchor_rel_y) = 0) OR
    (anchor_kind = 'element' AND num_nonnulls(element_id, anchor_rel_x, anchor_rel_y) = 3)
  ),
  ADD CONSTRAINT comment_threads_resolved_ck CHECK ((resolved_at IS NULL) = (resolved_by IS NULL));

-- فهرست گفت‌وگوهای حل‌شده را هم می‌خوانَد؛ ایندکسِ قبلی فقط بازها را داشت.
DROP INDEX comment_threads_board_idx;
CREATE INDEX comment_threads_board_idx ON comment_threads (board_id, created_at);

-- ═══ پیام و منشن ═════════════════════════════════════════════════════════════
--
-- پیامِ حذف‌شده واقعاً می‌رود، پس `deleted_at` ستونی بود که هیچ‌وقت پر نمی‌شد. منشن «خوانده شد» لازم دارد و آرایه جای آن را ندارد.

ALTER TABLE comments
  DROP COLUMN deleted_at,
  DROP COLUMN mentions;
CREATE INDEX comments_thread_idx ON comments (thread_id, created_at);

CREATE TABLE comment_mentions (
  comment_id uuid NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  read_at    timestamptz,
  PRIMARY KEY (comment_id, user_id)
);
CREATE INDEX comment_mentions_user_idx ON comment_mentions (user_id);
