import type { PostgrestError } from '@supabase/supabase-js'

/** Melempar galat Postgrest bila ada; selain itu mengembalikan data. */
export function unwrap<T>(res: { data: T | null; error: PostgrestError | null }): T {
  if (res.error) throw res.error
  if (res.data === null) throw new Error('Respons kosong dari server.')
  return res.data
}

/**
 * Seperti `unwrap`, tetapi untuk query yang tipenya tidak dapat diturunkan otomatis
 * (mis. nama tabel dinamis atau embed relasi). Pemanggil menyatakan bentuk hasil.
 */
export function unwrapAs<T>(res: { data: unknown; error: PostgrestError | null }): T {
  if (res.error) throw res.error
  if (res.data === null || res.data === undefined) throw new Error('Respons kosong dari server.')
  return res.data as T
}

/** Untuk operasi tulis tanpa data balik. */
export function unwrapVoid(res: { error: PostgrestError | null }): void {
  if (res.error) throw res.error
}

export const PAGE_SIZE = 25

/** Rentang baris (inklusif) untuk `.range()` pada halaman 1-based. */
export function pageRange(page: number, size = PAGE_SIZE): [number, number] {
  const from = (Math.max(1, page) - 1) * size
  return [from, from + size - 1]
}

export function totalPages(count: number, size = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(count / size))
}
