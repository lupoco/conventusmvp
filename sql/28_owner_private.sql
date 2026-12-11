-- 28_owner_private.sql — kurucuya özel alan ve "yalnız ben" paketleri (kurucu kararı 2026-12-10)
--
-- Kurucu, aynen: "Tamam, bazı yüklediğim şeyleri de sadece ben göreceğim. Ve bana özel şeyler de kalması lazım burada."
--
-- Kurulan:
--   1. Özel alan (yönetim uygulaması → Özel sekmesi): conventity_owner_items (dosya ya da not) ve özel owner-private
--      deposu. Yalnız süper yönetici (conventity_is_admin('ecosystem')) okur ve yazar; site yöneticisi göremez.
--      Hiçbir site sayfası bu tabloya ya da depoya bağlanmaz.
--   2. Paketlerde owner_only: işaretli paketi yalnız süper yönetici görür (üye, grup ve site yöneticisi göremez).
--
-- İdempotent. Geri alma: 28_owner_private_ROLLBACK.sql (önce özel dosyalar indirilmeli; dolu depo silinmez).

create table if not exists public.conventity_owner_items (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('file', 'note')),
  title      text not null check (length(title) between 1 and 200),
  body       text check (length(body) <= 20000),
  path       text check (path is null or path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._ -]{1,160}$'),
  bytes      bigint check (bytes is null or bytes between 1 and 52428800),
  mime       text check (mime is null or length(mime) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'file' and path is not null) or (kind = 'note' and path is null))
);
alter table public.conventity_owner_items enable row level security;
drop policy if exists owner_items_owner on public.conventity_owner_items;
create policy owner_items_owner on public.conventity_owner_items for all to authenticated
  using (public.conventity_is_admin('ecosystem')) with check (public.conventity_is_admin('ecosystem'));
grant select, insert, update, delete on public.conventity_owner_items to authenticated;
revoke all on public.conventity_owner_items from anon;

insert into storage.buckets (id, name, public, file_size_limit)
select 'owner-private', 'owner-private', false, 52428800
where not exists (select 1 from storage.buckets where id = 'owner-private');

drop policy if exists owner_private_all on storage.objects;
create policy owner_private_all on storage.objects for all to authenticated
  using (bucket_id = 'owner-private' and public.conventity_is_admin('ecosystem'))
  with check (bucket_id = 'owner-private' and public.conventity_is_admin('ecosystem'));

-- 2. "Yalnız ben" paketleri
alter table public.conventity_org_packages add column if not exists owner_only boolean not null default false;

drop policy if exists org_packages_read on public.conventity_org_packages;
create policy org_packages_read on public.conventity_org_packages for select to authenticated
  using (active and not owner_only and public.conventity_org_in_group(group_id));
drop policy if exists org_packages_staff_sel on public.conventity_org_packages;
create policy org_packages_staff_sel on public.conventity_org_packages for select to authenticated
  using (public.conventity_is_admin('org') and not owner_only);
drop policy if exists org_packages_staff_upd on public.conventity_org_packages;
create policy org_packages_staff_upd on public.conventity_org_packages for update to authenticated
  using (public.conventity_is_admin('org') and not owner_only)
  with check (public.conventity_is_admin('org') and not owner_only);

drop policy if exists org_packages_obj_read on storage.objects;
create policy org_packages_obj_read on storage.objects for select to authenticated
  using (bucket_id = 'org-packages'
         and (public.conventity_is_admin('ecosystem')
              or exists (select 1 from public.conventity_org_packages p
                          join public.conventity_org_downloads d on d.package_id = p.id
                         where p.pdf_path = storage.objects.name and p.active and not p.owner_only
                           and public.conventity_org_in_group(p.group_id)
                           and d.auth_user_id = auth.uid() and d.at > now() - interval '5 minutes')));
drop policy if exists org_packages_obj_staff_sel on storage.objects;
create policy org_packages_obj_staff_sel on storage.objects for select to authenticated
  using (bucket_id = 'org-packages' and public.conventity_is_admin('org')
         and not exists (select 1 from public.conventity_org_packages p where p.owner_only and storage.objects.name like p.id || '/%'));
drop policy if exists org_packages_obj_staff_ins on storage.objects;
create policy org_packages_obj_staff_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'org-packages' and public.conventity_is_admin('org')
              and not exists (select 1 from public.conventity_org_packages p where p.owner_only and storage.objects.name like p.id || '/%'));
drop policy if exists org_packages_obj_staff_upd on storage.objects;
create policy org_packages_obj_staff_upd on storage.objects for update to authenticated
  using (bucket_id = 'org-packages' and public.conventity_is_admin('org')
         and not exists (select 1 from public.conventity_org_packages p where p.owner_only and storage.objects.name like p.id || '/%'))
  with check (bucket_id = 'org-packages' and public.conventity_is_admin('org')
              and not exists (select 1 from public.conventity_org_packages p where p.owner_only and storage.objects.name like p.id || '/%'));

create or replace function public.conventity_org_pkg_open(p_package text)
returns text language plpgsql volatile security definer set search_path to 'public'
as $$
declare v_path text; v_group text; v_own boolean;
begin
  select pdf_path, group_id, owner_only into v_path, v_group, v_own from public.conventity_org_packages where id = p_package and active;
  if v_path is null or not public.conventity_org_in_group(v_group) then return null; end if;
  if v_own and not public.conventity_is_admin('ecosystem') then return null; end if;
  insert into public.conventity_org_downloads (auth_user_id, package_id) values (auth.uid(), p_package);
  return v_path;
end $$;

notify pgrst, 'reload schema';
