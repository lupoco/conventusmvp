-- 23 · conventity.org üyelik talepleri (kurucu isteği 2026-12-07: "Üye olmayanlar da üyelik talebinde bulunsun,
--      yönetim ekranında bana düşsün ve onayımla üye olabilsinler").
-- Talep org-otp işlevinden status='pending', auth_user_id boş olarak yazılır. Onay yönetim uygulamasından:
-- 'pending' → 'invited' (kişi kod isteyerek girer). Ret: satır silinir.
-- Bu dosya 30 günlük silmeyi taleplere de uygular: onaylanmayan talep 30 gün sonra silinir.
create or replace function public.conventity_org_purge()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n_inv int; n_req int; n_usr int;
begin
  delete from public.conventity_org_members m
   where m.status = 'invited' and m.auth_user_id is null and m.created_at < now() - interval '30 days';
  get diagnostics n_inv = row_count;

  delete from public.conventity_org_members m
   where m.status = 'pending' and m.auth_user_id is null and m.created_at < now() - interval '30 days';
  get diagnostics n_req = row_count;

  delete from auth.users u
   where u.raw_user_meta_data ->> 'src' = 'org'
     and u.created_at < now() - interval '30 days'
     and not exists (select 1 from public.conventity_org_members m where m.auth_user_id = u.id or m.email = lower(u.email))
     and not exists (select 1 from public.conventity_roles r where r.auth_user_id = u.id)
     and not exists (select 1 from public.conventus_registrations g where g.user_id = u.id)
     and coalesce(u.encrypted_password, '') = ''
     and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider <> 'email')
     and not exists (select 1 from public.conventity_people p where p.auth_user_id = u.id or lower(p.email) = lower(u.email));
  get diagnostics n_usr = row_count;
  return jsonb_build_object('invites', n_inv, 'requests', n_req, 'accounts', n_usr);
end $$;
revoke execute on function public.conventity_org_purge() from public, anon, authenticated;

-- Karar izi (etik kapısı koşulu 2, 2026-12-07): talebin onayı ya da reddi conventity_audit'e yazılır.
-- Kişisel veri yazılmaz: yalnız zaman, karar veren yönetici ve sonuç (approve/reject). record_id boş kalır.
create or replace function public.conventity_org_request_log()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.status = 'pending' and new.status in ('invited','active') then
    insert into public.conventity_audit(actor_auth_uid, table_name, action, diff)
    values (auth.uid(), 'conventity_org_members', 'update', jsonb_build_object('org_request', 'approve'));
  elsif tg_op = 'DELETE' and old.status = 'pending' then
    insert into public.conventity_audit(actor_auth_uid, table_name, action, diff)
    values (auth.uid(), 'conventity_org_members', 'delete',
            jsonb_build_object('org_request', case when old.created_at < now() - interval '30 days' then 'expired' else 'reject' end));
  end if;
  return null;
end $$;
revoke execute on function public.conventity_org_request_log() from public, anon, authenticated;
drop trigger if exists conventity_org_request_log on public.conventity_org_members;
create trigger conventity_org_request_log after update or delete on public.conventity_org_members
  for each row execute function public.conventity_org_request_log();

-- Doğrulama (yalnız yapı)
select has_function_privilege('anon', 'public.conventity_org_purge()', 'execute') as anon_cagirabilir,
       exists(select 1 from pg_trigger where tgname = 'conventity_org_request_log') as iz_tetikleyici,
       exists(select 1 from cron.job where jobname = 'conventity_org_purge') as job_var;
