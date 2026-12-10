-- 25b_org_downloads_strict.sql — conventity.org v3.42 yayımlandıktan SONRA çalışır.
-- PDF bağlantısı yalnız son 5 dakikada conventity_org_pkg_open() ile indirme kaydı yazılmışsa açılır.
-- Geri alma: sql/25_org_groups.sql içindeki org_packages_obj_read kuralı yeniden çalıştırılır.

drop policy if exists org_packages_obj_read on storage.objects;
create policy org_packages_obj_read on storage.objects for select to authenticated
  using (bucket_id = 'org-packages'
         and (public.conventity_is_admin('ecosystem')
              or exists (select 1 from public.conventity_org_packages p
                          join public.conventity_org_downloads d on d.package_id = p.id
                         where p.pdf_path = storage.objects.name and p.active
                           and public.conventity_org_in_group(p.group_id)
                           and d.auth_user_id = auth.uid() and d.at > now() - interval '5 minutes')));

notify pgrst, 'reload schema';
