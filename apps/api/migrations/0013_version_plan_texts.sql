-- 0013_version_plan_texts.sql — «تاریخچه‌ی نسخه» به صفحه‌ی قیمت برمی‌گردد، این بار با کدِ پشتش (ماژول M7، گام ۵٫۵، ADR-077).
--
-- `0011` این جمله را برداشت چون چیزی پشتش نبود. حالا هست، و هر پلن عددِ خودش را می‌گوید؛ عددها همان ستونِ
-- `version_retention_days`ِ `0012` اند و `pnpm db:fk-test` ناهم‌خوانی‌شان را قرمز می‌کند.

UPDATE plans SET features = features || '["۷ روز تاریخچه‌ی نسخه"]'  WHERE code IN ('free', 'personal');
UPDATE plans SET features = features || '["۳۰ روز تاریخچه‌ی نسخه"]' WHERE code = 'pro';
UPDATE plans SET features = features || '["۹۰ روز تاریخچه‌ی نسخه"]' WHERE code = 'team';
