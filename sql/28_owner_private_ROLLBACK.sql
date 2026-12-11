-- 28_owner_private_ROLLBACK.sql — özel alanı ve owner_only paket işaretini kaldırır.
-- Özel depodaki dosyalar önce indirilmeli; dolu depo silinmez, tablo da yalnız boşsa silinir.

do $$ begin
  if exists (select 1 from storage.objects where bucket_id = 'owner-private') then
    raise exception 'owner-private deposu boş değil; önce dosyaları indirip silin';
  end if;
end $$;
drop policy if exists owner_private_all on storage.objects;
delete from storage.buckets where id = 'owner-private';
drop table if exists public.conventity_owner_items;

-- Paket kuralları sql/25b ve sql/26 haline döner.
drop policy if exists org_packages_read on public.conventity_org_packages;
create policy org_packages_read on public.conventity_org_packages for select to authenticated
  using (active and public.conventity_org_in_group(group_id));
drop policy if exists org_packages_staff_sel on public.conventity_org_packages;
create policy org_packages_staff_sel on public.conventity_org_packages for select to authenticated
  using (public.conventity_is_admin('org'));
drop policy if exists org_packages_staff_upd on public.conventity_org_packages;
create policy org_packages_staff_upd on public.conventity_org_packages for update to authenticated
  using (public.conventity_is_admin('org')) with check (public.conventity_is_admin('org'));
drop policy if exists org_packages_obj_staff_sel on storage.objects;
create policy org_packages_obj_staff_sel on storage.objects for select to authenticated
  using (bucket_id = 'org-packages' and public.conventity_is_admin('org'));
drop policy if exists org_packages_obj_staff_ins on storage.objects;
create policy org_packages_obj_staff_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'org-packages' and public.conventity_is_admin('org'));
drop policy if exists org_packages_obj_staff_upd on storage.objects;
create policy org_packages_obj_staff_upd on storage.objects for update to authenticated
  using (bucket_id = 'org-packages' and public.conventity_is_admin('org'))
  with check (bucket_id = 'org-packages' and public.conventity_is_admin('org'));
drop policy if exists org_packages_obj_read on storage.objects;
create policy org_packages_obj_read on storage.objects for select to authenticated
  using (bucket_id = 'org-packages'
         and (public.conventity_is_admin('ecosystem')
              or exists (select 1 from public.conventity_org_packages p
                          join public.conventity_org_downloads d on d.package_id = p.id
                         where p.pdf_path = storage.objects.name and p.active
                           and public.conventity_org_in_group(p.group_id)
                           and d.auth_user_id = auth.uid() and d.at > now() - interval '5 minutes')));
create or replace function public.conventity_org_pkg_open(p_package text)
returns text language plpgsql volatile security definer set search_path to 'public'
as $$
declare v_path text; v_group text;
begin
  select pdf_path, group_id into v_path, v_group from public.conventity_org_packages where id = p_package and active;
  if v_path is null or not public.conventity_org_in_group(v_group) then return null; end if;
  insert into public.conventity_org_downloads (auth_user_id, package_id) values (auth.uid(), p_package);
  return v_path;
end $$;
alter table public.conventity_org_packages drop column if exists owner_only;

notify pgrst, 'reload schema';
