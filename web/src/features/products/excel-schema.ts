import { parseDecimalId } from '@/lib/parse'

/**
 * Kolom impor/ekspor produk. `key` = nama kunci yang dikenali RPC import_products().
 * Satu sumber kebenaran untuk templat, ekspor, dan pembacaan berkas.
 */
export interface ExcelColumn {
  key: string
  header: string
  numeric: boolean
  width: number
  /** true = hanya diekspor/diimpor bila pengguna berhak melihat harga modal. */
  costOnly?: boolean
}

export const EXCEL_COLUMNS: readonly ExcelColumn[] = [
  { key: 'sku', header: 'SKU', numeric: false, width: 18 },
  { key: 'name', header: 'Nama Barang', numeric: false, width: 36 },
  { key: 'barcode', header: 'Barcode', numeric: false, width: 18 },
  { key: 'category', header: 'Kategori', numeric: false, width: 18 },
  { key: 'brand', header: 'Merek', numeric: false, width: 16 },
  { key: 'unit', header: 'Satuan', numeric: false, width: 10 },
  { key: 'description', header: 'Deskripsi', numeric: false, width: 30 },
  { key: 'min_stock', header: 'Stok Minimum', numeric: true, width: 14 },
  { key: 'max_stock', header: 'Stok Maksimum', numeric: true, width: 14 },
  { key: 'cost_price', header: 'Harga Modal', numeric: true, width: 14, costOnly: true },
  { key: 'price_offline', header: 'Harga Toko', numeric: true, width: 14 },
  { key: 'price_shopee', header: 'Harga Shopee', numeric: true, width: 14 },
  { key: 'price_tokopedia', header: 'Harga Tokopedia', numeric: true, width: 16 },
]

export const MAX_IMPORT_ROWS = 5000
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024

/** Mengubah judul kolom menjadi bentuk pembanding: huruf kecil, tanpa spasi/tanda baca. */
export function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

const HEADER_LOOKUP: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string>()
  for (const c of EXCEL_COLUMNS) {
    m.set(normalizeHeader(c.header), c.key)
    m.set(normalizeHeader(c.key), c.key)
  }
  // Sinonim umum.
  m.set('namaproduk', 'name')
  m.set('nama', 'name')
  m.set('hargajual', 'price_offline')
  m.set('hargapokok', 'cost_price')
  m.set('stokmin', 'min_stock')
  m.set('stokmax', 'max_stock')
  return m
})()

export type SheetCell = string | number | boolean | Date | null | undefined

export interface MappedImport {
  /** Baris siap kirim ke RPC (urut sama dengan berkas, baris kosong dilewati). */
  rows: Record<string, string>[]
  /** Nomor baris Excel (1-based, baris judul = 1) untuk setiap elemen `rows`. */
  sourceRows: number[]
  /** Judul kolom di berkas yang tidak dikenali (diabaikan). */
  ignoredHeaders: string[]
  /** Kolom wajib yang tidak ditemukan. */
  missingRequired: string[]
}

function cellToString(v: SheetCell): string {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return '' // tanggal tidak dipakai pada kolom mana pun
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  return String(v).trim()
}

/**
 * Memetakan data lembar kerja (baris pertama = judul) ke baris impor.
 * - Judul kolom dicocokkan longgar (Indonesia/kunci), kolom asing diabaikan.
 * - Kolom angka dinormalkan dari format Indonesia ("1.500.000", "12,5") ke angka standar;
 *   nilai yang tidak dapat dibaca dikirim apa adanya agar database melaporkannya per baris.
 */
export function mapSheetToImport(sheet: ReadonlyArray<ReadonlyArray<SheetCell>>, canViewCost = true): MappedImport {
  const result: MappedImport = { rows: [], sourceRows: [], ignoredHeaders: [], missingRequired: [] }
  const header = sheet[0] ?? []

  const colIndex = new Map<string, number>()
  header.forEach((h, i) => {
    const raw = cellToString(h)
    if (raw === '') return
    const key = HEADER_LOOKUP.get(normalizeHeader(raw))
    if (!key) {
      result.ignoredHeaders.push(raw)
      return
    }
    // Kolom harga modal diabaikan bila pengguna tidak berhak (database juga menolak menulisnya).
    const def = EXCEL_COLUMNS.find((c) => c.key === key)
    if (def?.costOnly && !canViewCost) {
      result.ignoredHeaders.push(raw)
      return
    }
    if (!colIndex.has(key)) colIndex.set(key, i)
  })

  for (const required of ['sku', 'name']) {
    if (!colIndex.has(required)) {
      result.missingRequired.push(EXCEL_COLUMNS.find((c) => c.key === required)?.header ?? required)
    }
  }
  if (result.missingRequired.length > 0) return result

  for (let r = 1; r < sheet.length; r++) {
    const line = sheet[r] ?? []
    const obj: Record<string, string> = {}
    let any = false
    for (const col of EXCEL_COLUMNS) {
      const idx = colIndex.get(col.key)
      if (idx === undefined) continue
      const raw = cellToString(line[idx])
      if (raw === '') continue
      any = true
      if (col.numeric) {
        const n = parseDecimalId(raw)
        obj[col.key] = n === null ? raw : String(n)
      } else {
        obj[col.key] = raw
      }
    }
    if (!any) continue
    result.rows.push(obj)
    result.sourceRows.push(r + 1)
  }
  return result
}

export interface ImportRowError {
  /** Nomor baris dalam berkas Excel. */
  row: number
  sku: string
  messages: string[]
}

/**
 * RPC melaporkan `row` = (urutan dalam array kiriman) + 1. Terjemahkan kembali ke nomor baris Excel
 * memakai `sourceRows`; bila di luar jangkauan, kembalikan nilai asli.
 */
export function translateImportErrors(
  errors: ReadonlyArray<{ row: number; sku?: string; messages?: string[] }>,
  sourceRows: readonly number[],
): ImportRowError[] {
  return errors.map((e) => ({
    row: sourceRows[e.row - 2] ?? e.row,
    sku: e.sku ?? '',
    messages: Array.isArray(e.messages) ? e.messages : [],
  }))
}
