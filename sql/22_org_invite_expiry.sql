-- 22 · conventity.org üyelik: kabul edilmeyen tanım ve yarım kalan hesap 30 günde silinir
-- NEREDE: conventity-fra (tteohyvagjxamclxaiqu). Tarih: 2026-12-07 (A açılışı, etik kapısı düzeltmesi 2).
-- Söz (conventity.org gizlilik metni): "Kabul edilmeyen bir tanım 30 gün sonra silinir."
--  (a) conventity_org_members: status='invited', hesaba bağlanmamış, 30 günden eski satır silinir.
--  (b) auth.users: yalnız org-otp işlevinin açtığı (user_metadata.src='org'), 30 günden eski, üyelik
--      satırı, rol kaydı ve başka platform kaydı olmayan hesap silinir.
-- İdempotent. Satır içeriği döndürmez.

create extension if not exists pg_cron;

create or replace function public.conventity_org_purge()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n_inv int; n_usr int;
begin
  delete from public.conventity_org_members m
   where m.status = 'invited' and m.auth_user_id is null and m.created_at < now() - interval '30 days';
  get diagnostics n_inv = row_count;

  delete from auth.users u
   where u.raw_user_meta_data ->> 'src' = 'org'
     and u.created_at < now() - interval '30 days'
     and not exists (select 1 from public.conventity_org_members m where m.auth_user_id = u.id or m.email = lower(u.email))
     and not exists (select 1 from public.conventity_roles r where r.auth_user_id = u.id)
     and not exists (select 1 from public.conventus_registrations g where g.user_id = u.id)
     -- conventity_org_forget() korumaları: parola, e-posta dışı sağlayıcı, kişi kaydı varsa hesap kalır
     and coalesce(u.encrypted_password, '') = ''
     and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider <> 'email')
     and not exists (select 1 from public.conventity_people p where p.auth_user_id = u.id or lower(p.email) = lower(u.email));
     -- Not: public.profiles conventity-fra'da yok; varsa buraya eklenir.
  get diagnostics n_usr = row_count;
  return jsonb_build_object('invites', n_inv, 'accounts', n_usr);
end $$;
revoke execute on function public.conventity_org_purge() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'conventity_org_purge';
select cron.schedule('conventity_org_purge', '17 3 * * *', 'select public.conventity_org_purge()');

-- Doğrulama (yalnız yapı)
select exists(select 1 from cron.job where jobname = 'conventity_org_purge') as job_var,
       has_function_privilege('anon', 'public.conventity_org_purge()', 'execute') as anon_cagirabilir;
