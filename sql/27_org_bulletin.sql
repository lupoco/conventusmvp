-- 27_org_bulletin.sql — conventity.org haftalık bülteninin e-postayla gönderimi (kurucu kararı 2026-12-10)
--
-- Kurucu, aynen: "Bir de bülten aboneliği önemli." Gönderim önerisine: "birinci önerine katılıyorum. Sistem oturduktan
-- sonra kendinden gidebilir daha sonrasında." Yani ilk haftalarda gönderimi yönetim uygulamasındaki "Gönder" düğmesiyle
-- süper yönetici başlatır; kendiliğinden gönderim ayrı bir karardır.
--
--   • Her üyeye tek tıkla ayrılma anahtarı (unsub_token). Anahtar yalnız e-postadaki ayrılma bağlantısında durur;
--     kimseye gösterilmez, üye ayrılınca satırla birlikte silinir. Anahtar yalnız bülteni kapatır, başka bir şey yapmaz.
--   • Gönderim kaydı (conventity_org_bulletin_sends): sayı, tür (deneme ya da gönderim), alıcı sayısı, zaman, gönderen.
--     ADRES TUTULMAZ. Aynı sayı ikinci kez gönderilemez (tekil kural). Kaydı yalnız süper yönetici okur.
--   • Gönderimi org-bulletin sunucu işlevi yapar (hizmet anahtarıyla); istemciden yazma yolu yoktur.
--
-- İdempotent. Geri alma: 27_org_bulletin_ROLLBACK.sql

alter table public.conventity_org_members add column if not exists unsub_token uuid not null default gen_random_uuid();
create unique index if not exists uq_conv_org_members_unsub on public.conventity_org_members(unsub_token);

create table if not exists public.conventity_org_bulletin_sends (
  id          bigserial primary key,
  issue       integer not null,
  kind        text not null,
  recipients  integer not null default 0,
  failed      integer not null default 0,
  status      text not null default 'sending',
  sent_at     timestamptz not null default now(),
  done_at     timestamptz,
  by_uid      uuid
);
do $c$ begin
  if not exists (select 1 from pg_constraint where conname = 'conventity_org_bulletin_sends_kind_check') then
    alter table public.conventity_org_bulletin_sends add constraint conventity_org_bulletin_sends_kind_check check (kind in ('test','send'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'conventity_org_bulletin_sends_status_check') then
    alter table public.conventity_org_bulletin_sends add constraint conventity_org_bulletin_sends_status_check check (status in ('sending','done','failed'));
  end if;
end $c$;
create unique index if not exists uq_conv_org_bulletin_send_issue on public.conventity_org_bulletin_sends(issue) where kind = 'send';

alter table public.conventity_org_bulletin_sends enable row level security;
drop policy if exists org_bulletin_sends_sel on public.conventity_org_bulletin_sends;
create policy org_bulletin_sends_sel on public.conventity_org_bulletin_sends for select to authenticated
  using (public.conventity_is_admin('ecosystem'));
revoke insert, update, delete on public.conventity_org_bulletin_sends from anon, authenticated;

notify pgrst, 'reload schema';

-- Doğrulama
select (select count(*) from information_schema.columns where table_name = 'conventity_org_members' and column_name = 'unsub_token') as unsub_col,
       (select count(*) from public.conventity_org_bulletin_sends) as sends,
       (select count(*) from public.conventity_org_members where bulletin and status = 'active') as subscribers;
