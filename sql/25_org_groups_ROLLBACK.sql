-- 25_org_groups_ROLLBACK.sql — 25_org_groups.sql'i geri alır; okuma kuralları sql/24 haline döner (nato_stakeholder bayrağı).
-- Önce 'nato' grubundaki üyelerin bayrağı geri yazılır.

update public.conventity_org_members m set nato_stakeholder = true
 where exists (select 1 from public.conventity_org_member_groups g where g.member_id = m.id and g.group_id = 'nato'
                 and (g.expires_at is null or g.expires_at > now()));

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'conventity_org_downloads_purge';
  end if;
end $$;

create or replace function public.conventity_org_is_nato()
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select coalesce(public.conventity_is_admin('ecosystem'), false)
      or (public.conventity_org_verified()
          and exists (select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
                       where a ->> 'method' in ('otp', 'magiclink')
                         and (a ->> 'timestamp') ~ '^[0-9]+$'
                         and (a ->> 'timestamp')::bigint > extract(epoch from now())::bigint - 7 * 86400)
          and exists (select 1 from public.conventity_org_members m
                       where m.auth_user_id = auth.uid() and m.status = 'active' and m.nato_stakeholder));
$$;

drop policy if exists org_packages_read on public.conventity_org_packages;
create policy org_packages_read on public.conventity_org_packages for select to authenticated
  using (active and public.conventity_org_is_nato());
drop policy if exists org_packages_obj_read on storage.objects;
create policy org_packages_obj_read on storage.objects for select to authenticated
  using (bucket_id = 'org-packages' and public.conventity_org_is_nato());

drop function if exists public.conventity_org_pkg_open(text);
drop function if exists public.conventity_org_my_groups();
drop function if exists public.conventity_org_in_group(text);
alter table public.conventity_org_packages drop constraint if exists conventity_org_packages_group_fk;
alter table public.conventity_org_packages drop column if exists group_id;
drop table if exists public.conventity_org_downloads;
drop table if exists public.conventity_org_member_groups;
drop table if exists public.conventity_org_groups;

notify pgrst, 'reload schema';
