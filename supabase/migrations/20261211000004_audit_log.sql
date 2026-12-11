-- =============================================================================
-- Migration 0004 — Audit log (append-only) + trigger audit generik
-- =============================================================================

create table public.audit_logs (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid,
  actor_id        uuid,
  table_name      text not null,
  record_id       uuid,
  action          text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old_data        jsonb,
  new_data        jsonb,
  changed_fields  text[],
  reason          text,
  created_at      timestamptz not null default now()
);
create index audit_logs_company_time_idx on public.audit_logs (company_id, created_at desc);
create index audit_logs_record_idx       on public.audit_logs (table_name, record_id);
create index audit_logs_actor_idx        on public.audit_logs (actor_id, created_at desc);

create trigger trg_audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function app.block_mutation();

create trigger trg_audit_logs_no_truncate
  before truncate on public.audit_logs
  for each statement execute function app.block_mutation();

-- Trigger audit generik.
--  * Argumen trigger (opsional) = nama kolom yang disamarkan, mis. audit_trigger('access_token').
--  * Alasan perubahan: set_config('app.change_reason', '...', true) di transaksi yang sama.
--  * UPDATE tanpa perubahan nyata (selain updated_at) dilewati.
create or replace function app.audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old     jsonb;
  v_new     jsonb;
  v_row     jsonb;
  v_company uuid;
  v_record  uuid;
  v_changed text[];
  v_reason  text;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new); end if;
  v_row := coalesce(v_new, v_old);

  -- Samarkan kolom sensitif.
  if tg_nargs > 0 then
    v_old := v_old - tg_argv;
    v_new := v_new - tg_argv;
  end if;

  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into v_changed
    from (
      select key as k from jsonb_each(v_new)
      where key <> 'updated_at' and (v_old -> key) is distinct from (v_new -> key)
    ) d;
    if v_changed is null then
      return new;  -- tidak ada perubahan berarti
    end if;
  end if;

  v_record := nullif(v_row ->> 'id', '')::uuid;
  v_company := nullif(v_row ->> 'company_id', '')::uuid;
  if tg_table_name = 'companies' then
    v_company := v_record;
  elsif tg_table_name = 'role_permissions' then
    select r.company_id into v_company from public.roles r where r.id = (v_row ->> 'role_id')::uuid;
  end if;

  v_reason := nullif(btrim(coalesce(current_setting('app.change_reason', true), '')), '');

  insert into public.audit_logs
    (company_id, actor_id, table_name, record_id, action, old_data, new_data, changed_fields, reason)
  values
    (v_company, auth.uid(), tg_table_name, v_record, tg_op, v_old, v_new, v_changed, v_reason);

  return coalesce(new, old);
end;
$$;

-- Pasang audit pada tabel fondasi.
create trigger trg_audit after insert or update or delete on public.companies
  for each row execute function app.audit_trigger();
create trigger trg_audit after insert or update or delete on public.branches
  for each row execute function app.audit_trigger();
create trigger trg_audit after insert or update or delete on public.profiles
  for each row execute function app.audit_trigger();
create trigger trg_audit after insert or update or delete on public.roles
  for each row execute function app.audit_trigger();
create trigger trg_audit after insert or update or delete on public.role_permissions
  for each row execute function app.audit_trigger();
create trigger trg_audit after insert or update or delete on public.user_roles
  for each row execute function app.audit_trigger();
create trigger trg_audit after insert or update or delete on public.user_permission_overrides
  for each row execute function app.audit_trigger();
create trigger trg_audit after insert or update or delete on public.app_settings
  for each row execute function app.audit_trigger();
create trigger trg_audit after insert or update or delete on public.document_sequence_configs
  for each row execute function app.audit_trigger();
