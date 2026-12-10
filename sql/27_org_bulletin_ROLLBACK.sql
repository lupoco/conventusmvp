-- 27_org_bulletin_ROLLBACK.sql — 27_org_bulletin.sql geri alma
drop table if exists public.conventity_org_bulletin_sends;
drop index if exists public.uq_conv_org_members_unsub;
alter table public.conventity_org_members drop column if exists unsub_token;
notify pgrst, 'reload schema';
