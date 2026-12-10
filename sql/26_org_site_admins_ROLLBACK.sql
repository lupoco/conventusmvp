-- 26_org_site_admins_ROLLBACK.sql — site yöneticisi rollerini ve kurallarını geri alır. Önce 'org' rolleri iptal edilir.
update public.conventity_roles set status = 'revoked' where scope = 'org';
delete from public.conventity_roles where scope = 'org';

drop trigger if exists trg_audit_conventity_org_members on public.conventity_org_members;
drop trigger if exists trg_audit_conventity_org_member_groups on public.conventity_org_member_groups;
drop trigger if exists trg_audit_conventity_org_packages on public.conventity_org_packages;
drop function if exists public.conventity_org_audit_trg();

drop policy if exists org_members_staff_sel on public.conventity_org_members;
drop policy if exists org_members_staff_ins on public.conventity_org_members;
drop policy if exists org_members_staff_upd on public.conventity_org_members;
drop policy if exists org_members_staff_del on public.conventity_org_members;
drop policy if exists org_member_groups_staff on public.conventity_org_member_groups;
drop policy if exists org_groups_staff_sel on public.conventity_org_groups;
drop policy if exists org_packages_staff_sel on public.conventity_org_packages;
drop policy if exists org_packages_staff_upd on public.conventity_org_packages;
drop policy if exists org_packages_obj_staff_ins on storage.objects;
drop policy if exists org_packages_obj_staff_upd on storage.objects;
drop policy if exists org_packages_obj_staff_sel on storage.objects;
drop policy if exists roles_org_staff_sel on public.conventity_roles;

alter table public.conventity_roles drop constraint if exists conventity_roles_scope_check;
alter table public.conventity_roles add constraint conventity_roles_scope_check check (scope = any (array[
  'ecosystem','convexus','conventus','conventlab','connectus','consultus','convergens','community','activity']));

notify pgrst, 'reload schema';
