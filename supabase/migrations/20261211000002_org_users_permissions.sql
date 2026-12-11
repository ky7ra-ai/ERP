-- =============================================================================
-- Migration 0002 — Organisasi, pengguna, role, permission
-- =============================================================================

create table public.companies (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(btrim(name)) > 0),
  legal_name  text,
  npwp        text,
  address     text,
  phone       text,
  email       text,
  timezone    text not null default 'Asia/Jakarta',
  currency    char(3) not null default 'IDR',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.branches (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete restrict,
  code        text not null check (code ~ '^[A-Z0-9_-]{1,20}$'),
  name        text not null check (length(btrim(name)) > 0),
  address     text,
  phone       text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, code),
  unique (company_id, id)
);

-- Profil 1:1 dengan auth.users. company_id NULL = akun belum dihubungkan ke perusahaan
-- (tidak punya akses apa pun sampai OWNER/Edge Function menghubungkannya).
create table public.profiles (
  id                 uuid primary key references auth.users(id) on delete cascade,
  company_id         uuid references public.companies(id) on delete restrict,
  full_name          text not null default '',
  phone              text,
  avatar_path        text,
  is_active          boolean not null default true,
  default_branch_id  uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (company_id, id),
  foreign key (company_id, default_branch_id) references public.branches(company_id, id)
);
create index profiles_company_idx on public.profiles (company_id);

create table public.roles (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id) on delete restrict,
  code         text not null check (code ~ '^[A-Z][A-Z0-9_]{1,29}$'),
  name         text not null check (length(btrim(name)) > 0),
  description  text,
  is_system    boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (company_id, code),
  unique (company_id, id)
);

-- Katalog izin global (sama untuk semua perusahaan); diisi oleh migration.
create table public.permissions (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique check (code ~ '^[a-z_]+\.[a-z_]+$'),
  module       text not null,
  action       text not null,
  description  text not null
);

create table public.role_permissions (
  role_id        uuid not null references public.roles(id) on delete cascade,
  permission_id  uuid not null references public.permissions(id) on delete cascade,
  created_at     timestamptz not null default now(),
  primary key (role_id, permission_id)
);
create index role_permissions_permission_idx on public.role_permissions (permission_id);

create table public.user_roles (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null,
  user_id     uuid not null,
  role_id     uuid not null,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  unique (user_id, role_id),
  -- FK komposit: pengguna & role wajib berada di perusahaan yang sama.
  foreign key (company_id, user_id) references public.profiles(company_id, id) on delete cascade,
  foreign key (company_id, role_id) references public.roles(company_id, id) on delete cascade
);
create index user_roles_role_idx on public.user_roles (role_id);

-- Pengecualian izin per pengguna: granted=true menambah, granted=false mencabut.
create table public.user_permission_overrides (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null,
  user_id        uuid not null,
  permission_id  uuid not null references public.permissions(id) on delete cascade,
  granted        boolean not null,
  created_at     timestamptz not null default now(),
  created_by     uuid,
  unique (user_id, permission_id),
  foreign key (company_id, user_id) references public.profiles(company_id, id) on delete cascade
);
create index user_permission_overrides_perm_idx on public.user_permission_overrides (permission_id);

-- updated_at
create trigger trg_companies_updated  before update on public.companies  for each row execute function app.set_updated_at();
create trigger trg_branches_updated   before update on public.branches   for each row execute function app.set_updated_at();
create trigger trg_profiles_updated   before update on public.profiles   for each row execute function app.set_updated_at();
create trigger trg_roles_updated      before update on public.roles      for each row execute function app.set_updated_at();

-- =============================================================================
-- Fungsi bantu akses (dipakai oleh kebijakan RLS)
-- =============================================================================

create or replace function app.current_company_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.company_id
  from public.profiles p
  where p.id = auth.uid() and p.is_active
$$;

-- Override per pengguna menang atas role; pengguna nonaktif tidak punya izin apa pun.
create or replace function app.has_permission(p_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select o.granted
      from public.user_permission_overrides o
      join public.permissions pm on pm.id = o.permission_id
      join public.profiles pr on pr.id = o.user_id
      where o.user_id = auth.uid()
        and pm.code = p_code
        and pr.is_active
        and pr.company_id = o.company_id
    ),
    exists (
      select 1
      from public.profiles pr
      join public.user_roles ur on ur.user_id = pr.id
      join public.role_permissions rp on rp.role_id = ur.role_id
      join public.permissions pm on pm.id = rp.permission_id
      where pr.id = auth.uid()
        and pr.is_active
        and pm.code = p_code
    )
  )
$$;

-- Anti-eskalasi: pemanggil hanya boleh memberi role yang seluruh izinnya ia miliki.
create or replace function app.can_grant_role(p_role_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1
    from public.role_permissions rp
    join public.permissions pm on pm.id = rp.permission_id
    where rp.role_id = p_role_id
      and not app.has_permission(pm.code)
  )
$$;

create or replace function app.can_grant_permission(p_permission_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.permissions pm
    where pm.id = p_permission_id and app.has_permission(pm.code)
  )
$$;

-- =============================================================================
-- Profil otomatis untuk setiap akun auth baru
-- =============================================================================
-- PENTING: hanya full_name yang diambil dari metadata. company_id TIDAK boleh
-- dibaca dari raw_user_meta_data karena metadata signup dikendalikan pengguna.
create or replace function app.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_user();

-- =============================================================================
-- Penjaga integritas
-- =============================================================================

-- Klien tidak boleh memindahkan perusahaan atau mengaktifkan/menonaktifkan diri
-- tanpa izin; perusahaan tidak boleh diubah sama sekali lewat API setelah terisi.
create or replace function app.guard_profile_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if app.is_system() then
    return new;
  end if;

  if new.id is distinct from old.id then
    raise exception 'ID profil tidak boleh diubah' using errcode = '42501';
  end if;

  if new.company_id is distinct from old.company_id then
    raise exception 'Perusahaan pengguna tidak dapat diubah lewat API' using errcode = '42501';
  end if;

  if new.is_active is distinct from old.is_active
     and not app.has_permission('users.manage') then
    raise exception 'Tidak berwenang mengubah status aktif pengguna' using errcode = '42501';
  end if;

  if new.id = auth.uid() and new.is_active = false and old.is_active = true then
    raise exception 'Tidak dapat menonaktifkan akun sendiri' using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger trg_profiles_guard
  before update on public.profiles
  for each row execute function app.guard_profile_update();

-- Perusahaan harus selalu punya minimal satu OWNER aktif.
create or replace function app.guard_last_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid;
  v_user    uuid;
  v_remaining int;
begin
  if tg_table_name = 'user_roles' then
    if not exists (
      select 1 from public.roles r
      where r.id = old.role_id and r.code = 'OWNER' and r.is_system
    ) then
      return old;
    end if;
    v_company := old.company_id;
    v_user := old.user_id;
  else -- profiles: penonaktifan
    if not (old.is_active and not new.is_active) then
      return new;
    end if;
    v_company := old.company_id;
    v_user := old.id;
  end if;

  select count(*) into v_remaining
  from public.user_roles ur
  join public.roles r on r.id = ur.role_id and r.code = 'OWNER' and r.is_system
  join public.profiles p on p.id = ur.user_id and p.is_active
  where ur.company_id = v_company
    and ur.user_id <> v_user;

  if v_remaining = 0 then
    raise exception 'Perusahaan harus memiliki minimal satu OWNER aktif' using errcode = '23514';
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger trg_user_roles_last_owner
  before delete on public.user_roles
  for each row execute function app.guard_last_owner();

create trigger trg_profiles_last_owner
  before update of is_active on public.profiles
  for each row execute function app.guard_last_owner();

-- Role sistem: tidak boleh dihapus / diganti kodenya; izin OWNER tidak boleh dicabut.
create or replace function app.guard_system_roles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'roles' then
    if old.is_system then
      if tg_op = 'DELETE' then
        raise exception 'Role sistem % tidak dapat dihapus', old.code using errcode = '42501';
      end if;
      if new.code is distinct from old.code or new.is_system is distinct from old.is_system then
        raise exception 'Kode/status role sistem % tidak dapat diubah', old.code using errcode = '42501';
      end if;
    elsif tg_op = 'UPDATE' and new.is_system is distinct from old.is_system and not app.is_system() then
      raise exception 'Status role sistem tidak dapat diubah lewat API' using errcode = '42501';
    end if;
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  -- role_permissions
  if tg_op = 'DELETE' and exists (
    select 1 from public.roles r
    where r.id = old.role_id and r.code = 'OWNER' and r.is_system
  ) and exists (select 1 from public.roles r where r.id = old.role_id) then
    raise exception 'Izin role OWNER tidak dapat dicabut' using errcode = '42501';
  end if;
  return old;
end;
$$;

create trigger trg_roles_system_guard
  before update or delete on public.roles
  for each row execute function app.guard_system_roles();

create trigger trg_role_permissions_system_guard
  before delete on public.role_permissions
  for each row execute function app.guard_system_roles();

-- Izin baru (migration berikutnya) otomatis diberikan ke semua role OWNER.
create or replace function app.grant_new_permission_to_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.role_permissions (role_id, permission_id)
  select r.id, new.id
  from public.roles r
  where r.code = 'OWNER' and r.is_system
  on conflict do nothing;
  return new;
end;
$$;

create trigger trg_permissions_grant_owner
  after insert on public.permissions
  for each row execute function app.grant_new_permission_to_owner();
