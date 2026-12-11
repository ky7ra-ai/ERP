-- =============================================================================
-- Migration 0008 — Perbaikan dari advisor Supabase (performa & keamanan)
-- =============================================================================

-- 1. search_path terkunci pada app.is_system (tetap SECURITY INVOKER agar
--    current_user mencerminkan pemanggil).
create or replace function app.is_system()
returns boolean
language sql
stable
set search_path = ''
as $$
  select current_user in ('postgres', 'supabase_admin', 'service_role')
$$;

-- 2. auth.uid() dibungkus (select ...) agar dievaluasi sekali per query, bukan per baris.
drop policy profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or (company_id = app.current_company_id() and app.has_permission('users.view'))
  );

drop policy profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (
    id = (select auth.uid())
    or (company_id = app.current_company_id() and app.has_permission('users.manage'))
  )
  with check (
    id = (select auth.uid())
    or (company_id = app.current_company_id() and app.has_permission('users.manage'))
  );

drop policy user_roles_select on public.user_roles;
create policy user_roles_select on public.user_roles for select to authenticated
  using (
    company_id = app.current_company_id()
    and (user_id = (select auth.uid()) or app.has_permission('users.view'))
  );

drop policy upo_select on public.user_permission_overrides;
create policy upo_select on public.user_permission_overrides for select to authenticated
  using (
    company_id = app.current_company_id()
    and (user_id = (select auth.uid()) or app.has_permission('users.view'))
  );

drop policy notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
drop policy notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy notifications_delete on public.notifications;
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

-- 3. Index untuk foreign key komposit (mempercepat join, cascade, dan pengecekan FK).
create index if not exists notifications_company_idx             on public.notifications (company_id);
create index if not exists profiles_company_branch_idx           on public.profiles (company_id, default_branch_id);
create index if not exists user_permission_overrides_user_idx    on public.user_permission_overrides (company_id, user_id);
create index if not exists user_roles_company_role_idx           on public.user_roles (company_id, role_id);
create index if not exists user_roles_company_user_idx           on public.user_roles (company_id, user_id);

-- Catatan advisor yang SENGAJA tidak diubah:
--  * document_sequences & idempotency_keys: RLS aktif tanpa policy = tertutup untuk klien (disengaja).
--  * public.my_access() & public.setup_first_company(): SECURITY DEFINER yang dapat dipanggil
--    pengguna login (disengaja); keduanya memvalidasi auth.uid() dan aturan bisnis di dalamnya,
--    dan tidak dapat dipanggil anon.
--  * "unused index": wajar karena database masih kosong.
