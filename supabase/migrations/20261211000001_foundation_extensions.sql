-- =============================================================================
-- EDISON BUSINESS MANAGEMENT — Migration 0001
-- Fondasi: ekstensi, schema `app`, fungsi utilitas umum.
-- =============================================================================

-- pg_trgm dipakai untuk pencarian nama/SKU (index GIN pada tahap master data).
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

-- Schema `app` berisi fungsi bantu & logika posting. TIDAK diekspos ke PostgREST
-- (jangan tambahkan `app` ke "Exposed schemas" di pengaturan API Supabase).
create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;

-- Pembaruan kolom updated_at otomatis.
create or replace function app.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- True bila kode berjalan sebagai peran istimewa (migration, service_role / Edge Function,
-- atau fungsi SECURITY DEFINER milik postgres). SENGAJA bukan SECURITY DEFINER:
-- current_user harus mencerminkan pemanggil, sehingga klien (peran `authenticated`)
-- tidak dapat memalsukannya.
create or replace function app.is_system()
returns boolean
language sql
stable
as $$
  select current_user in ('postgres', 'supabase_admin', 'service_role')
$$;

-- Penolak UPDATE/DELETE untuk tabel append-only (audit log, ledger).
create or replace function app.block_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Tabel % bersifat append-only; % tidak diizinkan. Gunakan transaksi koreksi/pembalik.',
    tg_table_name, tg_op
    using errcode = '42501';
end;
$$;
