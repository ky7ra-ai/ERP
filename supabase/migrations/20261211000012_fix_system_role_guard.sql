-- =============================================================================
-- Migration 0012 — Perbaikan penjaga role sistem
--
-- Cacat di 0002: app.guard_system_roles() berjalan SECURITY DEFINER sehingga pemanggilan
-- app.is_system() di dalamnya SELALU true (current_user = pemilik fungsi). Akibatnya pemegang
-- izin roles.manage dapat (a) mengubah kode role kustom menjadi 'OWNER' dan (b) menandai role
-- kustom sebagai role sistem lewat UPDATE.
--
-- Perbaikan: fungsi dijadikan SECURITY INVOKER (RLS tetap membatasi baris yang terlihat) dan
-- kode role bawaan dicadangkan.
-- =============================================================================

create or replace function app.guard_system_roles()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_table_name = 'roles' then
    if tg_op = 'DELETE' then
      if old.is_system then
        raise exception 'Role sistem % tidak dapat dihapus', old.code using errcode = '42501';
      end if;
      return old;
    end if;

    -- UPDATE
    if old.is_system then
      if new.code is distinct from old.code or new.is_system is distinct from old.is_system then
        raise exception 'Kode/status role sistem % tidak dapat diubah', old.code using errcode = '42501';
      end if;
    elsif not app.is_system() then
      if new.is_system then
        raise exception 'Status role sistem tidak dapat diubah lewat API' using errcode = '42501';
      end if;
      if new.code is distinct from old.code and new.code in ('OWNER', 'ADMIN', 'KASIR', 'GUDANG') then
        raise exception 'Kode % dicadangkan untuk role sistem', new.code using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  -- role_permissions: izin role OWNER tidak boleh dicabut (kecuali role-nya sendiri sedang dihapus).
  if tg_op = 'DELETE' and exists (
    select 1 from public.roles r
    where r.id = old.role_id and r.code = 'OWNER' and r.is_system
  ) then
    raise exception 'Izin role OWNER tidak dapat dicabut' using errcode = '42501';
  end if;
  return old;
end;
$$;
