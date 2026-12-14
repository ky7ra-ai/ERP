import { parseDecimalId } from '@/lib/parse'

/** Jenis dokumen stok yang dapat dibuat pengguna dari layar. */
export type PostableDocType = 'opening' | 'receipt' | 'issue' | 'adjustment'

export const DOC_TYPE_LABEL: Record<string, string> = {
  opening: 'Saldo awal',
  receipt: 'Stok masuk',
  issue: 'Stok keluar',
  adjustment: 'Penyesuaian',
  stocktake: 'Stock opname',
}

const MOVEMENT_LABEL: Record<string, string> = {
  ...DOC_TYPE_LABEL,
  transfer_in: 'Transfer masuk',
  transfer_out: 'Transfer keluar',
  sale: 'Penjualan',
  sales_return: 'Retur penjualan',
  purchase: 'Pembelian',
  purchase_return: 'Retur pembelian',
}

export function movementLabel(type: string): string {
  return MOVEMENT_LABEL[type] ?? type
}

export const MOVEMENT_TYPES = Object.keys(MOVEMENT_LABEL)

/** Jumlah dalam format Indonesia ("1,5"). null bila bukan angka. */
export function parseQty(input: string): number | null {
  return parseDecimalId(input)
}

/** Dokumen yang mewajibkan alasan. */
export function reasonRequired(type: PostableDocType): boolean {
  return type === 'issue' || type === 'adjustment'
}

/** Dokumen yang menambah stok sehingga harga modal per satuan relevan. */
export function takesCost(type: PostableDocType): boolean {
  return type === 'opening' || type === 'receipt'
}

export interface LineDraft {
  key: string
  productId: string
  /** Teks tampilan (SKU · nama). */
  productLabel: string
  baseUnitId: string
  unitId: string
  quantity: string
  unitCost: string
  note: string
}

export type LineErrors = Record<string, { quantity?: string; unitCost?: string; product?: string }>

/** Memeriksa baris sebelum dikirim; mengembalikan galat per baris (kunci = LineDraft.key). */
export function validateLines(type: PostableDocType, lines: LineDraft[]): { errors: LineErrors; ok: boolean; message: string | null } {
  const errors: LineErrors = {}
  if (lines.length === 0) return { errors, ok: false, message: 'Tambahkan minimal satu barang.' }
  if (lines.length > 500) return { errors, ok: false, message: 'Maksimal 500 baris per dokumen.' }

  const seen = new Set<string>()
  for (const l of lines) {
    const e: LineErrors[string] = {}
    if (l.productId === '') e.product = 'Pilih barang.'
    else if (type === 'opening') {
      if (seen.has(l.productId)) e.product = 'Barang ganda pada saldo awal.'
      seen.add(l.productId)
    }

    const q = parseQty(l.quantity)
    if (q === null) e.quantity = 'Isi jumlah.'
    else if (q === 0) e.quantity = 'Jumlah tidak boleh 0.'
    else if (type !== 'adjustment' && q < 0) e.quantity = 'Jumlah harus lebih dari 0.'
    else if (Math.abs(q) > 1_000_000_000) e.quantity = 'Jumlah terlalu besar.'

    if (takesCost(type) && l.unitCost.trim() !== '') {
      const c = parseQty(l.unitCost)
      if (c === null || c < 0) e.unitCost = 'Harga tidak valid.'
    }
    if (Object.keys(e).length > 0) errors[l.key] = e
  }
  const ok = Object.keys(errors).length === 0
  return { errors, ok, message: ok ? null : 'Periksa baris yang bertanda merah.' }
}

export interface LinePayload {
  product_id: string
  unit_id: string
  quantity: number
  unit_cost?: number
  note?: string
}

/** Bentuk yang diterima RPC post_stock_document. Pemanggil sudah lolos validateLines. */
export function buildLinesPayload(type: PostableDocType, lines: LineDraft[]): LinePayload[] {
  return lines.map((l) => {
    const out: LinePayload = {
      product_id: l.productId,
      unit_id: l.unitId || l.baseUnitId,
      quantity: parseQty(l.quantity) ?? 0,
    }
    if (takesCost(type) && l.unitCost.trim() !== '') {
      const c = parseQty(l.unitCost)
      if (c !== null) out.unit_cost = c
    }
    const note = l.note.trim()
    if (note !== '') out.note = note
    return out
  })
}

export type StockLevel = 'out' | 'low' | 'ok'

export function stockLevel(qty: number, minStock: number): StockLevel {
  if (qty <= 0) return 'out'
  if (minStock > 0 && qty <= minStock) return 'low'
  return 'ok'
}

export const STOCK_LEVEL_LABEL: Record<StockLevel, string> = {
  out: 'Habis',
  low: 'Menipis',
  ok: 'Tersedia',
}

/** "+5" / "−3" / "0" untuk kolom mutasi. */
export function formatSignedQty(n: number, format: (v: number) => string): string {
  if (n > 0) return `+${format(n)}`
  if (n < 0) return `−${format(Math.abs(n))}`
  return format(0)
}

/** Selisih hitung fisik terhadap sistem; null bila belum dihitung/tidak valid. */
export function countDiff(counted: string, system: number): number | null {
  if (counted.trim() === '') return null
  const c = parseQty(counted)
  if (c === null || c < 0) return null
  return Math.round((c - system) * 10000) / 10000
}

/** Kunci idempotensi acak untuk satu percobaan kirim (8–200 karakter). */
export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(n) ? n : 0
}

export interface StockSummary {
  productCount: number
  inStockCount: number
  outOfStock: number
  lowStock: number
  totalQty: number
  /** null = tidak berhak melihat nilai persediaan. */
  totalValue: number | null
}

/** Mem-parse JSON dari RPC stock_summary tanpa mempercayai bentuknya. */
export function parseStockSummary(raw: unknown): StockSummary {
  const r = isRecord(raw) ? raw : {}
  return {
    productCount: num(r.product_count),
    inStockCount: num(r.in_stock_count),
    outOfStock: num(r.out_of_stock),
    lowStock: num(r.low_stock),
    totalQty: num(r.total_qty),
    totalValue: r.total_value === null || r.total_value === undefined ? null : num(r.total_value),
  }
}

export interface PostResult {
  documentId: string | null
  docNumber: string | null
  lineCount: number
  counted?: number
  adjusted?: number
}

/** Mem-parse hasil post_stock_document / post_stocktake. */
export function parsePostResult(raw: unknown): PostResult {
  const r = isRecord(raw) ? raw : {}
  const out: PostResult = {
    documentId: typeof r.document_id === 'string' ? r.document_id : null,
    docNumber: typeof r.doc_number === 'string' ? r.doc_number : null,
    lineCount: num(r.line_count),
  }
  if (r.counted !== undefined) out.counted = num(r.counted)
  if (r.adjusted !== undefined) out.adjusted = num(r.adjusted)
  return out
}

/** Isian hitung fisik → angka, null (kosong = belum dihitung), atau 'invalid'. */
export function toNullableCount(input: string): number | null | 'invalid' {
  if (input.trim() === '') return null
  const n = parseQty(input)
  if (n === null || n < 0 || n > 1_000_000_000) return 'invalid'
  return n
}

export const STOCKTAKE_STATUS: Record<string, { label: string; tone: 'amber' | 'green' | 'slate' }> = {
  draft: { label: 'Berjalan', tone: 'amber' },
  posted: { label: 'Diposting', tone: 'green' },
  cancelled: { label: 'Dibatalkan', tone: 'slate' },
}
