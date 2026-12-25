-- 0012_board_versions.sql — هر نسخه‌ی بورد فایلِ خودش را دارد (ماژول M7، گام ۵٫۱، ADR-073 و ADR-077).
--
-- ═══ چرا ═════════════════════════════════════════════════════════════════════
--
-- `0001` این جدول را با `snapshot_id` ساخت، ولی فشرده‌سازی snapshotهای کهنه را **اول از انبار و بعد از دیتابیس**
-- پاک می‌کند: فایلِ نسخه می‌رفت و حذفِ ردیف با خطای FK می‌شکست. پس نسخه به snapshot وصل نیست و بایتِ خودش را دارد.
--
-- ★ جدول تا امروز هیچ نویسنده‌ای نداشته و خالی است. اگر جایی ردیف داشته باشد، `NOT NULL`های بی‌پیش‌فرض همین‌جا
--   صریح می‌شکنند، نه اینکه نسخه‌ای بی‌بایت بمانَد.

ALTER TABLE board_versions
  DROP COLUMN snapshot_id,
  ADD COLUMN storage_key    varchar(500) NOT NULL UNIQUE,   -- versions/<boardId>/<versionId>.ybin در باکتِ snapshots
  ADD COLUMN seq_upto       bigint       NOT NULL,          -- آخرین seqی که در این نسخه هست ⇒ «از آن به بعد عوض شده؟»
  ADD COLUMN byte_size      integer      NOT NULL,
  ADD COLUMN state_vector   bytea        NOT NULL,          -- بازیابی با همین می‌سنجد که فایل واقعاً همان است
  ADD COLUMN retention_days integer      NOT NULL CHECK (retention_days > 0),
  ADD CONSTRAINT board_versions_kind_ck CHECK (kind IN ('auto', 'manual', 'pre_restore'));

-- رفتنِ یک کاربر نسخه‌ی بوردِ دیگران را نمی‌بَرد و جلوی حذفش را هم نمی‌گیرد (همان قاعده‌ی `board_updates.origin_user_id`).
ALTER TABLE board_versions
  DROP CONSTRAINT board_versions_created_by_fkey,
  ADD CONSTRAINT board_versions_created_by_fkey
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX board_versions_board_idx ON board_versions (board_id, created_at DESC);

-- ═══ نگهداشت، به‌تفکیکِ پلن (تصمیمِ مالک، ۱۴۰۵/۱۰/۰۳) ═══════════════════════════
--
-- رایگان ۷ روز · فضای شخصی ۷ روز · حرفه‌ای ۳۰ روز · تیمی ۹۰ روز.
--
-- ★ پیش‌فرض فقط برای پر کردنِ ردیف‌های امروز است و همان‌جا برداشته می‌شود: پلنِ بعدی باید عددش را صریح بگوید.

ALTER TABLE plans
  ADD COLUMN version_retention_days integer NOT NULL DEFAULT 7 CHECK (version_retention_days > 0);
ALTER TABLE plans ALTER COLUMN version_retention_days DROP DEFAULT;

UPDATE plans SET version_retention_days = 30 WHERE code = 'pro';
UPDATE plans SET version_retention_days = 90 WHERE code = 'team';
