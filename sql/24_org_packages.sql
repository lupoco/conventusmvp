-- 24_org_packages.sql — conventity.org paydaş paketleri (kurucu kararı 2026-12-10)
--
-- Kurucu, aynen: "Conventity'e eklemek istiyorum ama iki paket olsa iyi olabilir, sadece NATO stakeholders'ların
-- görebileceği." Soru kartı yanıtları: yetki → "Görev onayım kapsıyor"; yer → conventity.org;
-- kim görür → kurucunun yönetim uygulamasında işaretlediği üyeler; içerik → PDF + aranabilir liste.
--
-- Kurulan:
--   1. conventity_org_members.nato_stakeholder: yalnız yönetici işaretler (yönetim uygulaması → Üyeler).
--   2. conventity_org_packages: paket başlığı, özeti, PDF yolu ve aranabilir liste (items, jsonb dizi).
--   3. org-packages deposu (özel): PDF'ler. Yalnız yönetici yükler; yalnız işaretli etkin üye okur.
--   4. conventity_org_is_nato(): okuma kuralının tek kaynağı. Kapı kuralıyla aynı: doğrulanmış e-posta oturumu,
--      son 7 günde kodla giriş, etkin üyelik; ayrıca nato_stakeholder. Yönetici her zaman okur.
--
-- İdempotent. Geri alma: 24_org_packages_ROLLBACK.sql

alter table public.conventity_org_members
  add column if not exists nato_stakeholder boolean not null default false;

create table if not exists public.conventity_org_packages (
  id          text primary key check (id ~ '^[a-z0-9-]{3,40}$'),
  title       text not null check (length(title) <= 160),
  title_tr    text check (length(title_tr) <= 160),
  summary     text check (length(summary) <= 600),
  summary_tr  text check (length(summary_tr) <= 600),
  source_note text check (length(source_note) <= 400),
  pdf_path    text check (pdf_path is null or pdf_path ~ '^[a-z0-9-]{3,40}/[A-Za-z0-9._-]{1,120}\.pdf$'),
  pdf_bytes   bigint check (pdf_bytes is null or pdf_bytes between 1 and 52428800),
  item_kind   text not null default 'innovator' check (item_kind in ('innovator', 'mission')),
  items       jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  sort        int not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.conventity_org_packages enable row level security;

create or replace function public.conventity_org_is_nato()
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
                       where m.auth_user_id = auth.uid() and m.status = 'active' and m.nato_stakeholder));
$$;

revoke all on function public.conventity_org_is_nato() from public;
grant execute on function public.conventity_org_is_nato() to anon, authenticated;

drop policy if exists org_packages_read on public.conventity_org_packages;
create policy org_packages_read on public.conventity_org_packages
  for select to authenticated
  using (active and public.conventity_org_is_nato());

drop policy if exists org_packages_admin on public.conventity_org_packages;
create policy org_packages_admin on public.conventity_org_packages
  for all to authenticated
  using (public.conventity_is_admin('ecosystem'))
  with check (public.conventity_is_admin('ecosystem'));

grant select, insert, update, delete on public.conventity_org_packages to authenticated;
revoke all on public.conventity_org_packages from anon;

-- Özel depo: yalnız PDF, en çok 50 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
select 'org-packages', 'org-packages', false, 52428800, array['application/pdf']
where not exists (select 1 from storage.buckets where id = 'org-packages');

drop policy if exists org_packages_obj_read on storage.objects;
create policy org_packages_obj_read on storage.objects
  for select to authenticated
  using (bucket_id = 'org-packages' and public.conventity_org_is_nato());

drop policy if exists org_packages_obj_admin_ins on storage.objects;
create policy org_packages_obj_admin_ins on storage.objects
  for insert to authenticated
  with check (bucket_id = 'org-packages' and public.conventity_is_admin('ecosystem'));

drop policy if exists org_packages_obj_admin_upd on storage.objects;
create policy org_packages_obj_admin_upd on storage.objects
  for update to authenticated
  using (bucket_id = 'org-packages' and public.conventity_is_admin('ecosystem'))
  with check (bucket_id = 'org-packages' and public.conventity_is_admin('ecosystem'));

drop policy if exists org_packages_obj_admin_del on storage.objects;
create policy org_packages_obj_admin_del on storage.objects
  for delete to authenticated
  using (bucket_id = 'org-packages' and public.conventity_is_admin('ecosystem'));

-- İki paketin başlıkları (liste ayrıca yazılır; PDF yönetim uygulamasından yüklenir).
insert into public.conventity_org_packages (id, title, title_tr, summary, summary_tr, source_note, item_kind, sort)
select 'diana-2027-cohort', 'NATO DIANA 2027 innovator cohort', 'NATO DIANA 2027 inovatör kohortu',
       '140 innovators selected through the six 2027 Momentum Challenges, with country, challenge, defence TRL, accelerator site and call to action.',
       '2027 Momentum Challenge''larıyla seçilen 140 inovatör: ülke, challenge, savunma TRL, accelerator site ve call to action.',
       'Source: NATO DIANA, "Explore the Innovator Factsheets" (2027). Shared with Defence & Security Days 2027 stakeholders.',
       'innovator', 1
where not exists (select 1 from public.conventity_org_packages where id = 'diana-2027-cohort');

insert into public.conventity_org_packages (id, title, title_tr, summary, summary_tr, source_note, item_kind, sort)
select 'mission-track-2026', 'NATO DIANA Mission Track 2026', 'NATO DIANA Mission Track 2026',
       '15 companies in DIANA''s follow-on adoption programme, with offer, use cases, defence activities and point of contact.',
       'DIANA''nın benimseme programındaki 15 şirket: sunduğu çözüm, kullanım alanları, savunma faaliyetleri ve iletişim kişisi.',
       'Source: NATO DIANA, "Mission Track 2026" booklet. Shared with Defence & Security Days 2027 stakeholders.',
       'mission', 2
where not exists (select 1 from public.conventity_org_packages where id = 'mission-track-2026');

notify pgrst, 'reload schema';

-- Doğrulama
select id, item_kind, jsonb_array_length(items) as items, pdf_path is not null as has_pdf, active
  from public.conventity_org_packages order by sort;
