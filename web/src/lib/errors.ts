/**
 * Menerjemahkan galat Supabase / PostgREST / Auth / jaringan menjadi pesan Indonesia yang ramah.
 * Pesan yang sengaja ditulis database (RAISE EXCEPTION, sudah berbahasa Indonesia) ditampilkan apa adanya.
 */

interface ErrorLike {
  message?: unknown
  code?: unknown
  details?: unknown
  hint?: unknown
  status?: unknown
  name?: unknown
}

const CONSTRAINT_MESSAGES: Record<string, string> = {
  products_sku_uk: 'SKU sudah dipakai produk lain.',
  products_barcode_uk: 'Barcode sudah dipakai produk lain.',
  product_units_barcode_uk: 'Barcode sudah dipakai produk/satuan lain.',
  product_units_product_id_unit_id_key: 'Satuan alternatif ini sudah ada pada produk.',
  categories_name_uk: 'Nama kategori sudah ada pada induk yang sama.',
  brands_name_uk: 'Nama merek sudah ada.',
  warehouses_one_default_uk: 'Hanya boleh ada satu gudang bawaan.',
  units_company_id_code_key: 'Kode satuan sudah ada.',
  suppliers_company_id_code_key: 'Kode supplier sudah ada.',
  customers_company_id_code_key: 'Kode pelanggan sudah ada.',
  warehouses_company_id_code_key: 'Kode gudang sudah ada.',
  warehouse_locations_warehouse_id_code_key: 'Kode lokasi sudah ada pada gudang ini.',
  product_images_one_primary_uk: 'Hanya boleh ada satu foto utama.',
  roles_company_id_code_key: 'Kode role sudah ada.',
  user_roles_user_id_role_id_key: 'Pengguna sudah memiliki role ini.',
}

const CHECK_MESSAGES: Record<string, string> = {
  products_sku_check: 'SKU hanya boleh huruf besar, angka, titik, garis, garis miring (maks 50 karakter).',
  products_barcode_check: 'Format barcode tidak valid (huruf, angka, titik, garis; maks 64 karakter).',
  products_check: 'Stok maksimum tidak boleh lebih kecil dari stok minimum.',
  units_code_check: 'Kode satuan hanya boleh huruf besar, angka, titik, garis (maks 20 karakter).',
  warehouses_code_check: 'Kode gudang hanya boleh huruf besar, angka, garis (maks 20 karakter).',
  warehouse_locations_code_check: 'Kode lokasi hanya boleh huruf besar, angka, titik, garis (maks 30 karakter).',
  suppliers_code_check: 'Kode supplier hanya boleh huruf besar, angka, titik, garis, garis miring (maks 30).',
  customers_code_check: 'Kode pelanggan hanya boleh huruf besar, angka, titik, garis, garis miring (maks 30).',
  suppliers_email_check: 'Format email tidak valid.',
  customers_email_check: 'Format email tidak valid.',
  suppliers_payment_term_days_check: 'Termin pembayaran harus antara 0 dan 365 hari.',
  customers_credit_limit_check: 'Batas kredit tidak boleh negatif.',
  product_units_factor_to_base_check: 'Faktor konversi harus lebih besar dari 0.',
}

/** Pola pesan teknis buatan PostgreSQL/PostgREST (bukan pesan Indonesia dari fungsi kita). */
const TECHNICAL = /(violates|permission denied|duplicate key|row-level security|invalid input syntax|syntax error|does not exist|could not|null value in column|JWT|schema cache)/i

function constraintName(text: string): string | null {
  const m = /constraint "([^"]+)"/.exec(text)
  return m?.[1] ?? null
}

function asErrorLike(e: unknown): ErrorLike {
  if (typeof e === 'object' && e !== null) return e as ErrorLike
  return {}
}

export function toUserMessage(error: unknown, fallback = 'Terjadi kesalahan. Coba lagi.'): string {
  if (error == null) return fallback
  if (typeof error === 'string') return error || fallback

  const e = asErrorLike(error)
  const message = typeof e.message === 'string' ? e.message : ''
  const code = typeof e.code === 'string' ? e.code : ''
  const details = typeof e.details === 'string' ? e.details : ''
  const status = typeof e.status === 'number' ? e.status : 0
  const combined = `${message} ${details}`

  // Jaringan
  if (error instanceof TypeError && /fetch|network/i.test(message)) {
    return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.'
  }
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.'
  }

  // Auth
  if (/invalid login credentials/i.test(message)) return 'Email atau kata sandi salah.'
  if (/email not confirmed/i.test(message)) return 'Email belum dikonfirmasi. Periksa kotak masuk Anda.'
  if (/user already registered/i.test(message)) return 'Email sudah terdaftar. Silakan masuk.'
  if (/password should be at least|weak password|password is too/i.test(message)) {
    return 'Kata sandi terlalu lemah. Gunakan minimal 8 karakter, kombinasikan huruf dan angka.'
  }
  if (/rate limit|too many requests|over_.*_rate_limit/i.test(message) || status === 429) {
    return 'Terlalu banyak percobaan. Tunggu beberapa saat lalu coba lagi.'
  }
  if (/signups? not allowed|signup is disabled/i.test(message)) {
    return 'Pendaftaran akun baru dinonaktifkan. Hubungi pemilik untuk dibuatkan akun.'
  }
  if (/invalid api key|apikey/i.test(message)) {
    return 'Kunci API aplikasi ditolak Supabase. Aplikasi ini dibangun dengan kunci yang salah; bangun ulang dengan publishable key yang benar.'
  }
  if (/jwt expired|invalid jwt|refresh token/i.test(message) || status === 401) {
    return 'Sesi Anda berakhir. Silakan masuk kembali.'
  }

  // PostgREST
  if (code === 'PGRST116') return 'Data tidak ditemukan atau Anda tidak berwenang melihatnya.'
  if (code === 'PGRST301') return 'Sesi Anda berakhir. Silakan masuk kembali.'

  // PostgreSQL
  switch (code) {
    case '23505': {
      const c = constraintName(combined)
      if (c && CONSTRAINT_MESSAGES[c]) return CONSTRAINT_MESSAGES[c]
      if (message && !TECHNICAL.test(message)) return message
      return 'Data ganda: kode atau nilai tersebut sudah dipakai.'
    }
    case '23503': {
      if (/still referenced|is referenced/i.test(combined)) {
        return 'Data ini masih dipakai oleh data lain, sehingga tidak dapat dihapus. Nonaktifkan atau arsipkan sebagai gantinya.'
      }
      return 'Data rujukan tidak ditemukan atau tidak valid.'
    }
    case '23514': {
      const c = constraintName(combined)
      if (c && CHECK_MESSAGES[c]) return CHECK_MESSAGES[c]
      if (message && !TECHNICAL.test(message)) return message
      return 'Nilai tidak memenuhi aturan data.'
    }
    case '23502':
      return 'Ada isian wajib yang belum diisi.'
    case '42501': {
      if (message && !TECHNICAL.test(message)) return message
      return 'Anda tidak berwenang melakukan tindakan ini.'
    }
    case '22023':
    case '22P02':
    case '22003':
    case 'P0001': {
      if (message && !TECHNICAL.test(message)) return message
      return 'Format data tidak valid.'
    }
    case '28000':
      return message || 'Anda harus masuk terlebih dahulu.'
    default:
      break
  }

  if (status === 403) return 'Anda tidak berwenang melakukan tindakan ini.'
  if (status >= 500) return 'Server sedang bermasalah. Coba lagi beberapa saat lagi.'

  if (message && !TECHNICAL.test(message)) return message
  return fallback
}

/** True bila galat menandakan sesi tidak valid lagi. */
export function isAuthExpired(error: unknown): boolean {
  const e = asErrorLike(error)
  const message = typeof e.message === 'string' ? e.message : ''
  return /jwt expired|invalid jwt/i.test(message) || e.code === 'PGRST301'
}
