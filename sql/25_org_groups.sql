-- 25_org_groups.sql — conventity.org üyelik statüleri, aşama 1 (kurucu kararı 2026-12-10)
--
-- Kurucu, aynen: "Ve Üye statüleri için ileriye dönük önerilerde başla mail adresi yazılırken de Tür adlarına göre
-- giriş talep ederken de seçebilsinler mi acaba?"
--
-- Kurulan:
--   1. Erişim grupları (conventity_org_groups) ve üyelik bağı (conventity_org_member_groups, isteğe bağlı bitiş tarihi).
--      Tek bayrak (nato_stakeholder) yerine: bir üye birden çok grupta olabilir, her paket bir gruba bağlanır.
--      İlk grup 'nato' (NATO paydaşları); bayrağı açık üyeler bu gruba taşınır. Bayrak sütunu geriye uyum için durur,
--      artık okunmaz (aşama 2'de kaldırılır).
--   2. conventity_org_in_group(grup): okuma kuralının tek kaynağı (yönetici her zaman; üye için doğrulanmış oturum,
--      son 7 günde kod, etkin üyelik, süresi dolmamış grup bağı). conventity_org_is_nato() bunu çağırır.
--   3. Kurumsal alan adı ipucu: grubun domain_hint dizisi (ör. nato.int). Yalnız yönetim uygulamasında öneri gösterir;
--      kimseyi kendiliğinden gruba almaz.
--   4. İndirme kaydı (conventity_org_downloads): site PDF bağlantısını conventity_org_pkg_open() ile ister, kayıt yazılır.
--      Yalnız yönetici okur; 12 ay sonra silinir. Kaydı zorunlu kılan depo kuralı: sql/25b (site v3.42 yayımlanınca).
--   5. Talep türü: üyelik talebinde kişinin seçtiği tür (firm, institution, subscriber) talebin kind sütununa yazılır
--      (org-otp v6); yönetici onaylarken değiştirebilir. Gruplar kendiliğinden seçilmez.
--
-- İdempotent. Geri alma: 25_org_groups_ROLLBACK.sql

create table if not exists public.conventity_org_groups (
  id          text primary key check (id ~ '^[a-z0-9-]{2,30}$'),
  name        text not null check (length(name) <= 80),
  name_tr     text check (length(name_tr) <= 80),
  note        text check (length(note) <= 400),
  domain_hint text[] not null default '{}'::text[],
  sort        int not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
alter table public.conventity_org_groups enable row level security;

create table if not exists public.conventity_org_member_groups (
  member_id  uuid not null references public.conventity_org_members(id) on delete cascade,
  group_id   text not null references public.conventity_org_groups(id) on delete cascade,
  added_at   timestamptz not null default now(),
  added_by   uuid,
  expires_at timestamptz,
  primary key (member_id, group_id)
);
alter table public.conventity_org_member_groups enable row level security;

create table if not exists public.conventity_org_downloads (
  id           bigint generated always as identity primary key,
  auth_user_id uuid not null,
  package_id   text not null,
  at           timestamptz not null default now()
);
create index if not exists conventity_org_downloads_u on public.conventity_org_downloads (auth_user_id, package_id, at desc);
alter table public.conventity_org_downloads enable row level security;

insert into public.conventity_org_groups (id, name, name_tr, note, domain_hint, sort)
select 'nato', 'NATO stakeholders', 'NATO paydaşları',
       'Members the administrator marks as NATO stakeholders. Opens the stakeholder packages.', array['nato.int'], 1
where not exists (select 1 from public.conventity_org_groups where id = 'nato');

insert into public.conventity_org_member_groups (member_id, group_id)
select m.id, 'nato' from public.conventity_org_members m
 where m.nato_stakeholder
   and not exists (select 1 from public.conventity_org_member_groups g where g.member_id = m.id and g.group_id = 'nato');

alter table public.conventity_org_packages add column if not exists group_id text not null default 'nato';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'conventity_org_packages_group_fk') then
    alter table public.conventity_org_packages add constraint conventity_org_packages_group_fk
      foreign key (group_id) references public.conventity_org_groups(id);
  end if;
end $$;

create or replace function public.conventity_org_in_group(p_group text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(public.conventity_is_admin('ecosystem'), false)
      or (public.conventity_org_verified()
          and exists (select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
                       where a ->> 'method' in ('otp', 'magiclink')
                         and (a ->> 'timestamp') ~ '^[0-9]+$'
                         and (a ->> 'timestamp')::bigint > extract(epoch from now())::bigint - 7 * 86400)
          and exists (select 1 from public.conventity_org_members m
                        join public.conventity_org_member_groups g on g.member_id = m.id
                        join public.conventity_org_groups gr on gr.id = g.group_id and gr.active
                       where m.auth_user_id = auth.uid() and m.status = 'active'
                         and g.group_id = p_group and (g.expires_at is null or g.expires_at > now())));
$$;
revoke all on function public.conventity_org_in_group(text) from public;
grant execute on function public.conventity_org_in_group(text) to anon, authenticated;

create or replace function public.conventity_org_is_nato()
returns boolean language sql stable security definer set search_path to 'public'
as $$ select public.conventity_org_in_group('nato'); $$;

-- Üyenin kendi grupları (yalnız ad ve bitiş; site üyelik ekranında gösterir).
create or replace function public.conventity_org_my_groups()
returns jsonb language sql stable security definer set search_path to 'public'
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', gr.id, 'name', gr.name, 'name_tr', gr.name_tr, 'expires_at', g.expires_at) order by gr.sort), '[]'::jsonb)
    from public.conventity_org_members m
    join public.conventity_org_member_groups g on g.member_id = m.id
    join public.conventity_org_groups gr on gr.id = g.group_id and gr.active
   where m.auth_user_id = auth.uid() and m.status = 'active' and (g.expires_at is null or g.expires_at > now());
$$;
revoke all on function public.conventity_org_my_groups() from public;
grant execute on function public.conventity_org_my_groups() to authenticated;

-- PDF indirme: kayıt yazılır, yol döner. Depo kuralı son 5 dakikadaki kaydı arar.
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
revoke all on function public.conventity_org_pkg_open(text) from public;
grant execute on function public.conventity_org_pkg_open(text) to authenticated;

-- Kurallar
drop policy if exists org_groups_admin on public.conventity_org_groups;
create policy org_groups_admin on public.conventity_org_groups for all to authenticated
  using (public.conventity_is_admin('ecosystem')) with check (public.conventity_is_admin('ecosystem'));
drop policy if exists org_member_groups_admin on public.conventity_org_member_groups;
create policy org_member_groups_admin on public.conventity_org_member_groups for all to authenticated
  using (public.conventity_is_admin('ecosystem')) with check (public.conventity_is_admin('ecosystem'));
drop policy if exists org_downloads_admin on public.conventity_org_downloads;
create policy org_downloads_admin on public.conventity_org_downloads for select to authenticated
  using (public.conventity_is_admin('ecosystem'));
grant select, insert, update, delete on public.conventity_org_groups, public.conventity_org_member_groups to authenticated;
grant select on public.conventity_org_downloads to authenticated;
revoke all on public.conventity_org_groups, public.conventity_org_member_groups, public.conventity_org_downloads from anon;

drop policy if exists org_packages_read on public.conventity_org_packages;
create policy org_packages_read on public.conventity_org_packages for select to authenticated
  using (active and public.conventity_org_in_group(group_id));

-- Depo okuma kuralı bu aşamada gruba bağlanır; "önce indirme kaydı" şartı sitenin v3.42'si yayımlandıktan sonra
-- sql/25b_org_downloads_strict.sql ile gelir (canlı sayfa bağlantıyı henüz kayıtsız istiyor).
drop policy if exists org_packages_obj_read on storage.objects;
create policy org_packages_obj_read on storage.objects for select to authenticated
  using (bucket_id = 'org-packages'
         and exists (select 1 from public.conventity_org_packages p
                      where p.pdf_path = storage.objects.name and p.active and public.conventity_org_in_group(p.group_id)));

-- 12 aydan eski indirme kaydı silinir (günlük; sql/23'teki temizlik işinin yanında).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'conventity_org_downloads_purge';
    perform cron.schedule('conventity_org_downloads_purge', '17 3 * * *',
      $c$delete from public.conventity_org_downloads where at < now() - interval '12 months'$c$);
  end if;
end $$;

notify pgrst, 'reload schema';

-- Doğrulama
select (select count(*) from public.conventity_org_groups) groups,
       (select count(*) from public.conventity_org_member_groups) bindings,
       (select count(*) from public.conventity_org_packages where group_id = 'nato') nato_packages;
