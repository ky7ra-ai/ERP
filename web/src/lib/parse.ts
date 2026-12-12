/**
 * Parsing angka gaya Indonesia dari kolom input teks.
 *
 *  - Bila ada koma: koma = desimal, titik = pemisah ribuan  ("1.500.000,50" → 1500000.5)
 *  - Tanpa koma, pola ribuan murni ("1.500.000", "12.345") → ribuan
 *  - Selain itu titik tunggal dianggap desimal ("0.5" → 0.5)
 *  - Ambigu seperti "1.250" dibaca 1250 (ribuan). Gunakan koma untuk desimal ("1,25").
 *
 * Mengembalikan null bila bukan angka yang valid.
 */
export function parseDecimalId(input: string | number | null | undefined): number | null {
  if (typeof input === 'number') return Number.isFinite(input) ? input : null
  if (input == null) return null

  let s = input.trim().replace(/\s+/g, '').replace(/^rp\.?/i, '')
  if (s === '') return null
  if (!/^-?[\d.,]+$/.test(s)) return null

  if (s.includes(',')) {
    if ((s.match(/,/g) ?? []).length > 1) return null
    s = s.replace(/\./g, '').replace(',', '.')
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '')
  } else if ((s.match(/\./g) ?? []).length > 1) {
    return null
  }

  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** Teks kosong → null, selain itu dipangkas. */
export function emptyToNull(v: string | null | undefined): string | null {
  const t = (v ?? '').trim()
  return t === '' ? null : t
}

/**
 * Membersihkan kata kunci pencarian agar aman dipakai di filter PostgREST `.or()`/`.ilike()`.
 * Karakter yang memiliki arti di sintaks filter dibuang.
 */
export function sanitizeSearch(term: string): string {
  return term
    .replace(/[,()%_*\\"'`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
}
