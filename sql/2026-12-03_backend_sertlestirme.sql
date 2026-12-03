-- 2026-12-03 · Backend sağlamlaştırma (conventity-fra)
-- 1) conventity_is_admin: yalnız active + süresi dolmamış rol sayılır
create or replace function public.conventity_is_admin(p_scope text default 'ecosystem')
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from conventity_roles r
    where r.auth_user_id = auth.uid()
      and r.role = 'admin'
      and r.status = 'active'
      and (r.expires_at is null or r.expires_at > now())
      and (r.scope = 'ecosystem' or r.scope = p_scope)
  );
$$;

-- 2) Yetki kontrolü eksik 3 fonksiyon
create or replace function public.conventus_clone_rating_dims(p_event_id uuid)
returns integer language plpgsql security definer set search_path to 'public' as $$
declare n int;
begin
  if not (public.conventity_is_admin('conventus') or public.conventus_sel_is_organizer(p_event_id)) then
    raise exception 'yetki yok' using errcode = '42501';
  end if;
  insert into public.conventus_rating_dimensions
    (event_id, code, label_en, label_tr, label_fr, label_de, help_en, help_tr, weight, sort_order, active)
  select p_event_id, d.code, d.label_en, d.label_tr, d.label_fr, d.label_de, d.help_en, d.help_tr, d.weight, d.sort_order, d.active
  from public.conventus_rating_dimensions d
  where d.event_id is null
    and not exists (select 1 from public.conventus_rating_dimensions x where x.event_id = p_event_id and x.code = d.code);
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.conventus_sel_clone_default_form(p_event_id uuid)
returns integer language plpgsql security definer set search_path to 'public' as $$
declare n int;
begin
  if not (public.conventity_is_admin('conventus') or public.conventus_sel_is_organizer(p_event_id)) then
    raise exception 'yetki yok' using errcode = '42501';
  end if;
  insert into public.conventus_selection_form_fields
    (event_id, field_key, section, label_en, label_tr, help_en, help_tr,
     input_type, options, is_core, is_required, is_scored, score_weight, sort_order, active)
  select p_event_id, f.field_key, f.section, f.label_en, f.label_tr, f.help_en, f.help_tr,
         f.input_type, f.options, f.is_core, f.is_required, f.is_scored, f.score_weight, f.sort_order, f.active
  from public.conventus_selection_form_fields f
  where f.event_id is null
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- convexus_import_pool_to_event: demo havuz aktarımı; şimdilik kimse istemciden çağırmaz
revoke execute on function public.convexus_import_pool_to_event(text, integer) from public, anon, authenticated;
revoke execute on function public.conventus_clone_rating_dims(uuid) from public, anon;
revoke execute on function public.conventus_sel_clone_default_form(uuid) from public, anon;
grant execute on function public.conventus_clone_rating_dims(uuid) to authenticated;
grant execute on function public.conventus_sel_clone_default_form(uuid) to authenticated;

-- 3) Supabase başlangıç şablonundan kalan boş, politikasız tablolar
do $$ begin
  if (select count(*) from public.projects) = 0 and (select count(*) from public.profiles) = 0 then
    drop table public.projects;
    drop table public.profiles;
  end if;
end $$;
