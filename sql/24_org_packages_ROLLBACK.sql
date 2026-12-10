-- 24_org_packages_ROLLBACK.sql — 24_org_packages.sql'i geri alır.
-- Depodaki PDF'ler önce yönetim uygulamasından ya da Storage panelinden silinmelidir; dolu depo silinmez.

drop policy if exists org_packages_obj_read on storage.objects;
drop policy if exists org_packages_obj_admin_ins on storage.objects;
drop policy if exists org_packages_obj_admin_upd on storage.objects;
drop policy if exists org_packages_obj_admin_del on storage.objects;
delete from storage.buckets where id = 'org-packages'
  and not exists (select 1 from storage.objects where bucket_id = 'org-packages');

drop table if exists public.conventity_org_packages;
drop function if exists public.conventity_org_is_nato();
alter table public.conventity_org_members drop column if exists nato_stakeholder;

notify pgrst, 'reload schema';
