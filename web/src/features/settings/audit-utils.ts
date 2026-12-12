import type { Json } from '@/types/database'

/** Awal hari (WIB, UTC+7 tanpa DST) sebagai ISO UTC. Masukan harus YYYY-MM-DD. */
export function dayStartIso(ymd: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null
  const d = new Date(`${ymd}T00:00:00+07:00`)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** Awal hari berikutnya (batas atas eksklusif untuk filter "sampai tanggal"). */
export function nextDayStartIso(ymd: string): string | null {
  const start = dayStartIso(ymd)
  if (start === null) return null
  return new Date(new Date(start).getTime() + 24 * 3600 * 1000).toISOString()
}

export const AUDIT_TABLES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'products', label: 'Produk' },
  { value: 'product_prices', label: 'Harga produk' },
  { value: 'product_costs', label: 'Harga modal' },
  { value: 'product_units', label: 'Satuan produk' },
  { value: 'product_images', label: 'Foto produk' },
  { value: 'units', label: 'Satuan' },
  { value: 'categories', label: 'Kategori' },
  { value: 'brands', label: 'Merek' },
  { value: 'warehouses', label: 'Gudang' },
  { value: 'warehouse_locations', label: 'Lokasi gudang' },
  { value: 'suppliers', label: 'Supplier' },
  { value: 'customers', label: 'Pelanggan' },
  { value: 'companies', label: 'Perusahaan' },
  { value: 'branches', label: 'Cabang' },
  { value: 'profiles', label: 'Profil pengguna' },
  { value: 'roles', label: 'Role' },
  { value: 'role_permissions', label: 'Izin role' },
  { value: 'user_roles', label: 'Role pengguna' },
  { value: 'user_permission_overrides', label: 'Pengecualian izin' },
  { value: 'app_settings', label: 'Pengaturan aplikasi' },
  { value: 'document_sequence_configs', label: 'Penomoran dokumen' },
]

export function tableLabel(name: string): string {
  return AUDIT_TABLES.find((t) => t.value === name)?.label ?? name
}

export const ACTION_LABEL: Record<string, string> = {
  INSERT: 'Tambah',
  UPDATE: 'Ubah',
  DELETE: 'Hapus',
}

function asRecord(v: Json | null): Record<string, Json | undefined> | null {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? v : null
}

export interface ChangeRow {
  field: string
  before: Json | undefined
  after: Json | undefined
}

/**
 * Baris perbandingan untuk tampilan rinci. UPDATE: hanya kolom yang berubah (`changed_fields`);
 * INSERT/DELETE: seluruh kolom sisi yang ada.
 */
export function changeRows(entry: {
  action: string
  old_data: Json | null
  new_data: Json | null
  changed_fields: string[] | null
}): ChangeRow[] {
  const before = asRecord(entry.old_data)
  const after = asRecord(entry.new_data)
  let fields: string[]
  if (entry.action === 'UPDATE') fields = entry.changed_fields ?? []
  else fields = Object.keys(after ?? before ?? {})
  return fields
    .filter((f) => f !== 'updated_at')
    .sort()
    .map((field) => ({ field, before: before?.[field], after: after?.[field] }))
}

export function showValue(v: Json | undefined): string {
  if (v === undefined || v === null) return '—'
  if (typeof v === 'string') return v === '' ? '(kosong)' : v
  if (typeof v === 'boolean') return v ? 'ya' : 'tidak'
  return typeof v === 'number' ? String(v) : JSON.stringify(v)
}
