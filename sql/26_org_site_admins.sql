-- 26_org_site_admins.sql — conventity.org yönetici rolleri (kurucu kararı 2026-12-10)
--
-- Kurucu, aynen: "Bi de üye statülerine Super admin veya elite üye eklesek mi ben ve bir kaç site yöneticisi için."
-- Ofisin önerisi (kurucu: "rol yapısını kurabilirsin"): bu bir üye statüsü değil, yetki rolüdür.
--   • Süper yönetici = conventity_roles 'ecosystem/admin' (bugün yalnız kurucu). Her şey; yönetici ekler/çıkarır,
--     indirme kaydını ve denetim kaydını görür, üyelik ayarlarını değiştirir.
--   • Site yöneticisi = conventity_roles 'org/admin' (conventity.org). Talep onaylar/reddeder, adres tanımlar,
--     üyeyi gruba ekler/çıkarır, paket PDF'i yükler. Yönetici ekleyemez, üye silemez (yalnız talep reddi),
--     indirme ve denetim kaydını göremez, üyelik ayarlarını değiştiremez.
--   • "Elite üye" görünür bir üst sınıf olarak kurulmaz (eşit erişim); gerekirse erişim grubu açılır.
--   • Her yazma işlemi conventity_audit'e düşer (kim, ne, ne zaman); denetimi yalnız süper yönetici okur.
-- conventity_is_admin('org'): süper yönetici için de doğrudur (kapsamı 'ecosystem' olan her yerde geçerli).
--
-- İdempotent. Geri alma: 26_org_site_admins_ROLLBACK.sql

-- 1. Rol kapsamına 'org' eklenir.
alter table public.conventity_roles drop constraint if exists conventity_roles_scope_check;
alter table public.conventity_roles add constraint conventity_roles_scope_check check (scope = any (array[
  'ecosystem','convexus','conventus','conventlab','connectus','consultus','convergens','community','activity','org']));

-- 2. Site yöneticisi yetkileri (süper yöneticinin mevcut 'ALL' kuralları aynen kalır).
drop policy if exists org_members_staff_sel on public.conventity_org_members;
create policy org_members_staff_sel on public.conventity_org_members for select to authenticated
  using (public.conventity_is_admin('org'));
drop policy if exists org_members_staff_ins on public.conventity_org_members;
create policy org_members_staff_ins on public.conventity_org_members for insert to authenticated
  with check (public.conventity_is_admin('org') and status = 'invited');
drop policy if exists org_members_staff_upd on public.conventity_org_members;
create policy org_members_staff_upd on public.conventity_org_members for update to authenticated
  using (public.conventity_is_admin('org')) with check (public.conventity_is_admin('org'));
drop policy if exists org_members_staff_del on public.conventity_org_members;
create policy org_members_staff_del on public.conventity_org_members for delete to authenticated
  using (public.conventity_is_admin('org') and status = 'pending');

drop policy if exists org_member_groups_staff on public.conventity_org_member_groups;
create policy org_member_groups_staff on public.conventity_org_member_groups for all to authenticated
  using (public.conventity_is_admin('org')) with check (public.conventity_is_admin('org'));
drop policy if exists org_groups_staff_sel on public.conventity_org_groups;
create policy org_groups_staff_sel on public.conventity_org_groups for select to authenticated
  using (public.conventity_is_admin('org'));

drop policy if exists org_packages_staff_sel on public.conventity_org_packages;
create policy org_packages_staff_sel on public.conventity_org_packages for select to authenticated
  using (public.conventity_is_admin('org'));
drop policy if exists org_packages_staff_upd on public.conventity_org_packages;
create policy org_packages_staff_upd on public.conventity_org_packages for update to authenticated
  using (public.conventity_is_admin('org')) with check (public.conventity_is_admin('org'));

drop policy if exists org_packages_obj_staff_ins on storage.objects;
create policy org_packages_obj_staff_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'org-packages' and public.conventity_is_admin('org'));
drop policy if exists org_packages_obj_staff_upd on storage.objects;
create policy org_packages_obj_staff_upd on storage.objects for update to authenticated
  using (bucket_id = 'org-packages' and public.conventity_is_admin('org'))
  with check (bucket_id = 'org-packages' and public.conventity_is_admin('org'));
-- Yükleme (upsert) okuma da ister: site yöneticisi depodaki paket PDF'lerini görür.
drop policy if exists org_packages_obj_staff_sel on storage.objects;
create policy org_packages_obj_staff_sel on storage.objects for select to authenticated
  using (bucket_id = 'org-packages' and public.conventity_is_admin('org'));

-- Site yöneticileri listesi (yalnız 'org/admin' satırları) yönetim uygulamasında rozet için okunur; yalnız süper yönetici yazar.
drop policy if exists roles_org_staff_sel on public.conventity_roles;
create policy roles_org_staff_sel on public.conventity_roles for select to authenticated
  using (scope = 'org' and public.conventity_is_admin('org'));

-- 3. Denetim kaydı: üyelik, grup bağı ve paket tablolarına yazma işlemleri. Kimliği uuid olmayan satırda record_id boş kalır.
create or replace function public.conventity_org_audit_trg()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
declare v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end; v_id text; v_rec uuid;
begin
  v_id := coalesce(v_row ->> 'id', v_row ->> 'member_id');
  if v_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_rec := v_id::uuid; end if;
  insert into conventity_audit (actor_auth_uid, actor_person_id, table_name, record_id, action, diff)
  values (auth.uid(), (select id from conventity_people where auth_user_id = auth.uid() limit 1), tg_table_name, v_rec, lower(tg_op),
          case tg_op when 'DELETE' then jsonb_build_object('old', to_jsonb(old))
                     when 'UPDATE' then jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new))
                     else jsonb_build_object('new', to_jsonb(new)) end);
  if tg_op = 'DELETE' then return old; end if; return new;
end $$;
revoke all on function public.conventity_org_audit_trg() from public;

drop trigger if exists trg_audit_conventity_org_members on public.conventity_org_members;
create trigger trg_audit_conventity_org_members after insert or update or delete on public.conventity_org_members
  for each row execute function public.conventity_org_audit_trg();
drop trigger if exists trg_audit_conventity_org_member_groups on public.conventity_org_member_groups;
create trigger trg_audit_conventity_org_member_groups after insert or update or delete on public.conventity_org_member_groups
  for each row execute function public.conventity_org_audit_trg();
drop trigger if exists trg_audit_conventity_org_packages on public.conventity_org_packages;
create trigger trg_audit_conventity_org_packages after update or delete on public.conventity_org_packages
  for each row execute function public.conventity_org_audit_trg();

notify pgrst, 'reload schema';

-- Doğrulama
select scope, role, count(*) from public.conventity_roles where role = 'admin' group by 1, 2;
