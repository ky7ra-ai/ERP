-- =============================================================================
-- Migration 0005 — Row Level Security & hak akses tabel (Tahap 1)
-- =============================================================================

-- Pertahanan berlapis: anon tidak boleh menyentuh tabel bisnis sama sekali.
revoke all on all tables in schema public from anon;
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on functions from anon;

alter table public.companies                 enable row level security;
alter table public.branches                  enable row level security;
alter table public.profiles                  enable row level security;
alter table public.roles                     enable row level security;
alter table public.permissions               enable row level security;
alter table public.role_permissions          enable row level security;
alter table public.user_roles                enable row level security;
alter table public.user_permission_overrides enable row level security;
alter table public.app_settings              enable row level security;
alter table public.document_sequence_configs enable row level security;
alter table public.document_sequences        enable row level security;
alter table public.notifications             enable row level security;
alter table public.idempotency_keys          enable row level security;
alter table public.audit_logs                enable row level security;

-- ---------------------------------------------------------------- companies
create policy companies_select on public.companies for select to authenticated
  using (id = app.current_company_id());
create policy companies_update on public.companies for update to authenticated
  using (id = app.current_company_id() and app.has_permission('settings.manage'))
  with check (id = app.current_company_id());
-- INSERT/DELETE: hanya lewat setup_first_company() / service_role.

-- ----------------------------------------------------------------- branches
create policy branches_select on public.branches for select to authenticated
  using (company_id = app.current_company_id());
create policy branches_insert on public.branches for insert to authenticated
  with check (company_id = app.current_company_id() and app.has_permission('settings.manage'));
create policy branches_update on public.branches for update to authenticated
  using (company_id = app.current_company_id() and app.has_permission('settings.manage'))
  with check (company_id = app.current_company_id());
create policy branches_delete on public.branches for delete to authenticated
  using (company_id = app.current_company_id() and app.has_permission('settings.manage'));

-- ----------------------------------------------------------------- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or (company_id = app.current_company_id() and app.has_permission('users.view'))
  );
create policy profiles_update on public.profiles for update to authenticated
  using (
    id = auth.uid()
    or (company_id = app.current_company_id() and app.has_permission('users.manage'))
  )
  with check (
    id = auth.uid()
    or (company_id = app.current_company_id() and app.has_permission('users.manage'))
  );
-- Kolom yang boleh diubah klien (company_id & id dikunci trigger).
revoke update on public.profiles from authenticated;
grant update (full_name, phone, avatar_path, is_active, default_branch_id) on public.profiles to authenticated;
revoke insert, delete on public.profiles from authenticated;

-- -------------------------------------------------------------------- roles
create policy roles_select on public.roles for select to authenticated
  using (company_id = app.current_company_id());
create policy roles_insert on public.roles for insert to authenticated
  with check (
    company_id = app.current_company_id()
    and app.has_permission('roles.manage')
    and is_system = false
    and code <> 'OWNER'
  );
create policy roles_update on public.roles for update to authenticated
  using (company_id = app.current_company_id() and app.has_permission('roles.manage'))
  with check (company_id = app.current_company_id());
create policy roles_delete on public.roles for delete to authenticated
  using (company_id = app.current_company_id() and app.has_permission('roles.manage') and not is_system);

-- -------------------------------------------------------------- permissions
create policy permissions_select on public.permissions for select to authenticated
  using (true);
revoke insert, update, delete on public.permissions from authenticated;

-- -------------------------------------------------------- role_permissions
create policy role_permissions_select on public.role_permissions for select to authenticated
  using (exists (select 1 from public.roles r
                 where r.id = role_id and r.company_id = app.current_company_id()));
create policy role_permissions_insert on public.role_permissions for insert to authenticated
  with check (
    app.has_permission('roles.manage')
    and exists (select 1 from public.roles r
                where r.id = role_id and r.company_id = app.current_company_id())
    and app.can_grant_permission(permission_id)
  );
create policy role_permissions_delete on public.role_permissions for delete to authenticated
  using (
    app.has_permission('roles.manage')
    and exists (select 1 from public.roles r
                where r.id = role_id and r.company_id = app.current_company_id())
  );
revoke update on public.role_permissions from authenticated;

-- --------------------------------------------------------------- user_roles
create policy user_roles_select on public.user_roles for select to authenticated
  using (
    company_id = app.current_company_id()
    and (user_id = auth.uid() or app.has_permission('users.view'))
  );
create policy user_roles_insert on public.user_roles for insert to authenticated
  with check (
    company_id = app.current_company_id()
    and app.has_permission('users.manage')
    and app.can_grant_role(role_id)
  );
create policy user_roles_delete on public.user_roles for delete to authenticated
  using (company_id = app.current_company_id() and app.has_permission('users.manage'));
revoke update on public.user_roles from authenticated;

-- ---------------------------------------------- user_permission_overrides
create policy upo_select on public.user_permission_overrides for select to authenticated
  using (
    company_id = app.current_company_id()
    and (user_id = auth.uid() or app.has_permission('users.view'))
  );
create policy upo_insert on public.user_permission_overrides for insert to authenticated
  with check (
    company_id = app.current_company_id()
    and app.has_permission('users.manage')
    and (granted = false or app.can_grant_permission(permission_id))
  );
create policy upo_update on public.user_permission_overrides for update to authenticated
  using (company_id = app.current_company_id() and app.has_permission('users.manage'))
  with check (
    company_id = app.current_company_id()
    and (granted = false or app.can_grant_permission(permission_id))
  );
create policy upo_delete on public.user_permission_overrides for delete to authenticated
  using (company_id = app.current_company_id() and app.has_permission('users.manage'));

-- ------------------------------------------------------------- app_settings
create policy app_settings_select on public.app_settings for select to authenticated
  using (company_id = app.current_company_id());
create policy app_settings_insert on public.app_settings for insert to authenticated
  with check (company_id = app.current_company_id() and app.has_permission('settings.manage'));
create policy app_settings_update on public.app_settings for update to authenticated
  using (company_id = app.current_company_id() and app.has_permission('settings.manage'))
  with check (company_id = app.current_company_id());
create policy app_settings_delete on public.app_settings for delete to authenticated
  using (company_id = app.current_company_id() and app.has_permission('settings.manage'));

-- ------------------------------------------------ document_sequence_configs
create policy dsc_all on public.document_sequence_configs for all to authenticated
  using (company_id = app.current_company_id() and app.has_permission('settings.manage'))
  with check (company_id = app.current_company_id() and app.has_permission('settings.manage'));

-- document_sequences & idempotency_keys: RLS aktif TANPA policy = tertutup untuk klien.
revoke all on public.document_sequences from authenticated;
revoke all on public.idempotency_keys   from authenticated;

-- ------------------------------------------------------------ notifications
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = auth.uid());
revoke insert, update on public.notifications from authenticated;
grant update (is_read, read_at) on public.notifications to authenticated;

-- --------------------------------------------------------------- audit_logs
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('audit.view'));
revoke insert, update, delete, truncate on public.audit_logs from authenticated;

-- ----------------------------------------------------- hak eksekusi fungsi
-- Fungsi bantu hanya untuk peran yang memerlukannya.
revoke execute on all functions in schema app from public, anon;
grant execute on function
  app.current_company_id(),
  app.has_permission(text),
  app.can_grant_role(uuid),
  app.can_grant_permission(uuid),
  app.is_system()
to authenticated, service_role;
grant execute on function
  app.next_doc_number(uuid, text, date),
  app.idempotency_begin(uuid, text, text, text),
  app.idempotency_complete(uuid, text, text, jsonb)
to service_role;
