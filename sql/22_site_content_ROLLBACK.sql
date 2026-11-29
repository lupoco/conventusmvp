-- 22_site_content_ROLLBACK.sql — 22_site_content.sql'i geri alır.
-- DİKKAT: yönetim ekranından girilmiş açıklama ve metinler SİLİNİR.
-- Önce yedek almak için:
--   select * from conventity_site_platforms;  select * from conventity_site_texts;
drop table if exists conventity_site_platforms;
drop table if exists conventity_site_texts;
drop function if exists conventity_site_touch();
notify pgrst, 'reload schema';
