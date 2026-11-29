-- ════════════════════════════════════════════════════════════════════════
-- 22_site_content.sql — Ana sayfa içeriği (platform kapıları + kısa metinler)
-- Hedef: conventity-prod. KURUCU ONAYI OLMADAN ÇALIŞTIRILMAZ.
-- Geri alma: 22_site_content_ROLLBACK.sql
--
-- Ne yapar
--   • conventity_site_platforms : altı platformun kapı içeriği (açıklama EN/TR, durum, sıra)
--   • conventity_site_texts     : ana sayfa kısa metinleri (ör. home.lead)
--   • Okuma: herkes (anon dahil) — bu içerik zaten açık sayfada görünür, kişisel veri yok.
--   • Yazma: yalnız conventity_is_admin('ecosystem').
--
-- Ön koşul: conventity_is_admin(text) mevcut.
-- İdempotent: tekrar çalıştırmak veri silmez, mevcut satırları değiştirmez.
-- ════════════════════════════════════════════════════════════════════════

-- 0) Ön kontrol — fonksiyon yoksa burada dur.
do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = 'conventity_is_admin') then
    raise exception 'conventity_is_admin(text) bulunamadi — once omurga kurulmali';
  end if;
end $$;

-- 1) Tablolar
create table if not exists conventity_site_platforms (
  key         text primary key
              check (key in ('conventus','convexus','conventlab','connectus','consultus','convergens')),
  name        text not null check (char_length(name) between 1 and 40),
  tagline_en  text not null default '' check (char_length(tagline_en) <= 160),
  tagline_tr  text not null default '' check (char_length(tagline_tr) <= 160),
  status      text not null default 'soon' check (status in ('open','soon','hidden')),
  sort_order  int  not null default 0,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

create table if not exists conventity_site_texts (
  key         text primary key check (key ~ '^[a-z0-9_.]{1,60}$'),
  value_en    text not null default '' check (char_length(value_en) <= 400),
  value_tr    text not null default '' check (char_length(value_tr) <= 400),
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

-- 2) Kim, ne zaman değiştirdi — istemciden gelen değere güvenilmez.
create or replace function conventity_site_touch() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

drop trigger if exists trg_site_platforms_touch on conventity_site_platforms;
create trigger trg_site_platforms_touch before insert or update on conventity_site_platforms
  for each row execute function conventity_site_touch();

drop trigger if exists trg_site_texts_touch on conventity_site_texts;
create trigger trg_site_texts_touch before insert or update on conventity_site_texts
  for each row execute function conventity_site_touch();

-- 3) RLS
alter table conventity_site_platforms enable row level security;
alter table conventity_site_texts     enable row level security;

drop policy if exists site_platforms_read  on conventity_site_platforms;
drop policy if exists site_platforms_write on conventity_site_platforms;
create policy site_platforms_read  on conventity_site_platforms
  for select to anon, authenticated using (true);
create policy site_platforms_write on conventity_site_platforms
  for all to authenticated
  using (conventity_is_admin('ecosystem'))
  with check (conventity_is_admin('ecosystem'));

drop policy if exists site_texts_read  on conventity_site_texts;
drop policy if exists site_texts_write on conventity_site_texts;
create policy site_texts_read  on conventity_site_texts
  for select to anon, authenticated using (true);
create policy site_texts_write on conventity_site_texts
  for all to authenticated
  using (conventity_is_admin('ecosystem'))
  with check (conventity_is_admin('ecosystem'));

revoke all on conventity_site_platforms, conventity_site_texts from anon, authenticated;
grant select on conventity_site_platforms, conventity_site_texts to anon, authenticated;
grant insert, update, delete on conventity_site_platforms, conventity_site_texts to authenticated;

-- 4) Başlangıç satırları — açıklamalar BOŞ; kurucu yönetim ekranından girer.
insert into conventity_site_platforms (key, name, status, sort_order)
select v.key, v.name, v.status, v.sort_order
from (values
  ('conventus',  'Conventus',  'open', 1),
  ('convexus',   'Convexus',   'soon', 2),
  ('conventlab', 'ConventLab', 'soon', 3),
  ('connectus',  'Connectus',  'soon', 4),
  ('consultus',  'Consultus',  'soon', 5),
  ('convergens', 'Convergens', 'soon', 6)
) as v(key, name, status, sort_order)
where not exists (select 1 from conventity_site_platforms p where p.key = v.key);

insert into conventity_site_texts (key)
select 'home.lead'
where not exists (select 1 from conventity_site_texts t where t.key = 'home.lead');

notify pgrst, 'reload schema';

-- 5) Doğrulama
select key, name, status, sort_order, tagline_en = '' as tagline_bos from conventity_site_platforms order by sort_order;
select key, value_en = '' as bos from conventity_site_texts;
select tablename, policyname, cmd, roles from pg_policies
where schemaname = 'public' and tablename in ('conventity_site_platforms','conventity_site_texts')
order by tablename, policyname;
-- Beklenen: 6 platform (conventus=open, digerleri soon, hepsi tagline_bos=true),
--           1 metin (home.lead, bos=true), 4 policy (2 read: anon+authenticated, 2 write: authenticated).
