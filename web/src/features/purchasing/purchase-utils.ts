import { parseDecimalId } from '@/lib/parse'

/** Pembulatan 2 desimal, setengah menjauhi nol (sama dengan numeric PostgreSQL). */
export function round2(n: number): number {
  const sign = n < 0 ? -1 : 1
  return (sign * Math.round(Math.abs(n) * 100 + 1e-7)) / 100
}

export type PaymentType = 'cash' | 'credit'
export type PayMethod = 'cash' | 'transfer' | 'qris' | 'other'

export const PAYMENT_TYPE_LABEL: Record<PaymentType, string> = { cash: 'Tunai', credit: 'Kredit' }

export const PAY_METHOD_LABEL: Record<PayMethod, string> = {
  cash: 'Tunai',
  transfer: 'Transfer bank',
  qris: 'QRIS',
  other: 'Lainnya',
}

export const PAY_METHODS: PayMethod[] = ['cash', 'transfer', 'qris', 'other']

// ------------------------------------------------------------------ faktur baru

export interface PurchaseLineDraft {
  key: string
  productId: string
  /** Teks tampilan (nama · SKU). */
  productLabel: string
  baseUnitId: string
  unitId: string
  quantity: string
  /** Harga per satuan yang dipilih. */
  unitPrice: string
  /** Potongan nominal untuk baris ini. */
  discount: string
  note: string
}

export interface LineCalc {
  qty: number
  price: number
  discount: number
  /** harga × jumlah − diskon baris (2 desimal). */
  total: number
}

/** null bila isian baris belum valid. */
export function calcLine(l: PurchaseLineDraft): LineCalc | null {
  const qty = parseDecimalId(l.quantity)
  const price = parseDecimalId(l.unitPrice)
  const discount = l.discount.trim() === '' ? 0 : parseDecimalId(l.discount)
  if (qty === null || price === null || discount === null) return null
  if (qty <= 0 || price < 0 || discount < 0) return null
  const total = round2(price * qty - discount)
  if (total < 0) return null
  return { qty, price, discount, total }
}

export interface Totals {
  subtotal: number
  headerDiscount: number
  otherCost: number
  total: number
  /** Bagian diskon/biaya header per baris (urutan sama dengan baris). Jumlahnya = otherCost − headerDiscount. */
  allocation: number[]
  /** Nilai baris + bagian alokasi = nilai persediaan masuk. */
  landed: number[]
}

/**
 * Pratinjau perhitungan yang sama dengan fungsi post_purchase di database:
 * diskon header & biaya lain dibagi sebanding nilai baris, sisa pembulatan ke baris terbesar.
 * Baris yang belum valid dihitung 0.
 */
export function computeTotals(lines: PurchaseLineDraft[], headerDiscount: number, otherCost: number): Totals {
  const lts = lines.map((l) => calcLine(l)?.total ?? 0)
  const subtotal = round2(lts.reduce((a, b) => a + b, 0))
  const adj = round2(otherCost - headerDiscount)
  const allocation = lts.map(() => 0)
  if (adj !== 0 && subtotal > 0) {
    let sum = 0
    let maxIdx = 0
    lts.forEach((lt, i) => {
      allocation[i] = round2((adj * lt) / subtotal)
      sum += allocation[i] ?? 0
      if (lt > (lts[maxIdx] ?? 0)) maxIdx = i
    })
    allocation[maxIdx] = round2((allocation[maxIdx] ?? 0) + (adj - sum))
  }
  return {
    subtotal,
    headerDiscount,
    otherCost,
    total: round2(subtotal + adj),
    allocation,
    landed: lts.map((lt, i) => round2(lt + (allocation[i] ?? 0))),
  }
}

export interface PurchaseForm {
  supplierId: string
  warehouseId: string
  purchaseDate: string
  paymentType: PaymentType
  dueDate: string
  supplierInvoiceNo: string
  headerDiscount: string
  otherCost: string
  paidAmount: string
  payMethod: PayMethod | ''
  notes: string
  lines: PurchaseLineDraft[]
}

export type LineErrors = Record<string, { quantity?: string; unitPrice?: string; discount?: string; product?: string }>

export interface PurchaseValidation {
  ok: boolean
  lineErrors: LineErrors
  fields: Partial<Record<'supplier' | 'warehouse' | 'date' | 'due' | 'discount' | 'otherCost' | 'paid' | 'method' | 'lines', string>>
}

function moneyOrNull(s: string): number | null {
  if (s.trim() === '') return 0
  return parseDecimalId(s)
}

export function validatePurchase(f: PurchaseForm, today: string): PurchaseValidation {
  const fields: PurchaseValidation['fields'] = {}
  const lineErrors: LineErrors = {}

  if (f.supplierId === '') fields.supplier = 'Pilih supplier.'
  if (f.warehouseId === '') fields.warehouse = 'Pilih gudang.'
  if (f.purchaseDate === '') fields.date = 'Isi tanggal.'
  else if (f.purchaseDate > today) fields.date = 'Tanggal tidak boleh di masa depan.'

  if (f.lines.length === 0) fields.lines = 'Tambahkan minimal satu barang.'
  else if (f.lines.length > 500) fields.lines = 'Maksimal 500 baris per faktur.'

  for (const l of f.lines) {
    const e: LineErrors[string] = {}
    const q = parseDecimalId(l.quantity)
    if (q === null) e.quantity = 'Isi jumlah.'
    else if (q <= 0) e.quantity = 'Harus lebih dari 0.'
    else if (q > 1_000_000_000) e.quantity = 'Terlalu besar.'

    const p = parseDecimalId(l.unitPrice)
    if (p === null) e.unitPrice = 'Isi harga.'
    else if (p < 0) e.unitPrice = 'Tidak boleh negatif.'

    if (l.discount.trim() !== '') {
      const d = parseDecimalId(l.discount)
      if (d === null || d < 0) e.discount = 'Diskon tidak valid.'
      else if (q !== null && p !== null && q > 0 && p >= 0 && d > round2(p * q)) e.discount = 'Melebihi nilai barang.'
    }
    if (Object.keys(e).length > 0) lineErrors[l.key] = e
  }

  const hd = moneyOrNull(f.headerDiscount)
  const oc = moneyOrNull(f.otherCost)
  if (hd === null || hd < 0) fields.discount = 'Diskon tidak valid.'
  if (oc === null || oc < 0) fields.otherCost = 'Biaya tidak valid.'

  const t = computeTotals(f.lines, hd ?? 0, oc ?? 0)
  if (hd !== null && hd > t.subtotal) fields.discount = 'Diskon melebihi total barang.'
  if (t.subtotal === 0 && round2((oc ?? 0) - (hd ?? 0)) !== 0 && f.lines.length > 0) {
    fields.otherCost = 'Biaya/diskon tidak dapat dibagi bila nilai barang 0.'
  }

  if (f.paymentType === 'credit') {
    if (f.dueDate !== '' && f.purchaseDate !== '' && f.dueDate < f.purchaseDate) fields.due = 'Jatuh tempo sebelum tanggal pembelian.'
    const paid = moneyOrNull(f.paidAmount)
    if (paid === null || paid < 0) fields.paid = 'Uang muka tidak valid.'
    else if (paid > t.total) fields.paid = 'Melebihi total faktur.'
    else if (paid > 0 && f.payMethod === '') fields.method = 'Pilih metode pembayaran.'
  } else if (t.total > 0 && f.payMethod === '') {
    fields.method = 'Pilih metode pembayaran.'
  }

  return {
    ok: Object.keys(fields).length === 0 && Object.keys(lineErrors).length === 0,
    lineErrors,
    fields,
  }
}

export interface PurchaseLinePayload {
  product_id: string
  unit_id: string
  quantity: number
  unit_price: number
  discount?: number
  note?: string
}

/** Isian baris → JSON untuk post_purchase. Pemanggil sudah lolos validatePurchase. */
export function buildPurchaseLines(lines: PurchaseLineDraft[]): PurchaseLinePayload[] {
  return lines.map((l) => {
    const c = calcLine(l)
    const out: PurchaseLinePayload = {
      product_id: l.productId,
      unit_id: l.unitId || l.baseUnitId,
      quantity: c?.qty ?? 0,
      unit_price: c?.price ?? 0,
    }
    if (c && c.discount > 0) out.discount = c.discount
    const note = l.note.trim()
    if (note !== '') out.note = note
    return out
  })
}

export interface PurchaseResult {
  purchaseId: string | null
  docNumber: string | null
  total: number
  paid: number
  balanceDue: number
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(n) ? n : 0
}

export function parsePurchaseResult(raw: unknown): PurchaseResult {
  const r = isRecord(raw) ? raw : {}
  return {
    purchaseId: typeof r.purchase_id === 'string' ? r.purchase_id : null,
    docNumber: typeof r.doc_number === 'string' ? r.doc_number : null,
    total: num(r.total),
    paid: num(r.paid),
    balanceDue: num(r.balance_due),
  }
}

export interface ReturnResult {
  returnId: string | null
  docNumber: string | null
  total: number
}

export function parseReturnResult(raw: unknown): ReturnResult {
  const r = isRecord(raw) ? raw : {}
  return {
    returnId: typeof r.return_id === 'string' ? r.return_id : null,
    docNumber: typeof r.doc_number === 'string' ? r.doc_number : null,
    total: num(r.total),
  }
}

// --------------------------------------------------------------- status utang

export type DueStatus = 'paid' | 'overpaid' | 'overdue' | 'due' | 'open'

export interface DueInfo {
  status: DueStatus
  label: string
  tone: 'green' | 'red' | 'amber' | 'blue' | 'slate'
}

/** Selisih hari kalender (to − from) dari dua tanggal "YYYY-MM-DD". */
export function daysBetween(from: string, to: string): number {
  const a = Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1, Number(from.slice(8, 10)))
  const b = Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 1, Number(to.slice(8, 10)))
  return Math.round((b - a) / 86_400_000)
}

/** Status pembayaran faktur dari sisa utang dan jatuh tempo. */
export function dueInfo(balanceDue: number, dueDate: string | null, today: string): DueInfo {
  if (balanceDue < 0) return { status: 'overpaid', label: 'Lebih bayar', tone: 'blue' }
  if (balanceDue === 0) return { status: 'paid', label: 'Lunas', tone: 'green' }
  if (dueDate) {
    const d = daysBetween(today, dueDate)
    if (d < 0) return { status: 'overdue', label: `Terlambat ${-d} hari`, tone: 'red' }
    if (d === 0) return { status: 'due', label: 'Jatuh tempo hari ini', tone: 'amber' }
    if (d <= 7) return { status: 'due', label: `Jatuh tempo ${d} hari lagi`, tone: 'amber' }
  }
  return { status: 'open', label: 'Belum lunas', tone: 'slate' }
}

// ---------------------------------------------------------------------- retur

export interface ReturnableLine {
  id: string
  /** Sisa yang bisa diretur, dalam satuan baris faktur. */
  remaining: number
}

export interface ReturnDraft {
  lineId: string
  quantity: string
  note: string
}

export interface ReturnValidation {
  ok: boolean
  errors: Record<string, string>
  message: string | null
}

/** Sisa retur dalam satuan baris (dibulatkan 4 desimal seperti di database). */
export function remainingReturnable(qtyBase: number, returnedQtyBase: number, factor: number): number {
  if (factor <= 0) return 0
  return Math.round(((qtyBase - returnedQtyBase) / factor) * 10000) / 10000
}

export function validateReturn(drafts: ReturnDraft[], lines: ReturnableLine[], reason: string): ReturnValidation {
  const errors: Record<string, string> = {}
  const byId = new Map(lines.map((l) => [l.id, l]))
  let chosen = 0
  for (const d of drafts) {
    if (d.quantity.trim() === '') continue
    chosen += 1
    const q = parseDecimalId(d.quantity)
    const line = byId.get(d.lineId)
    if (q === null) errors[d.lineId] = 'Jumlah tidak valid.'
    else if (q <= 0) errors[d.lineId] = 'Harus lebih dari 0.'
    else if (!line || q > line.remaining + 1e-9) errors[d.lineId] = 'Melebihi sisa yang bisa diretur.'
  }
  if (chosen === 0) return { ok: false, errors, message: 'Isi jumlah retur minimal pada satu barang.' }
  if (reason.trim() === '') return { ok: false, errors, message: 'Alasan retur wajib diisi.' }
  const ok = Object.keys(errors).length === 0
  return { ok, errors, message: ok ? null : 'Periksa baris yang bertanda merah.' }
}

export interface ReturnLinePayload {
  purchase_line_id: string
  quantity: number
  note?: string
}

export function buildReturnLines(drafts: ReturnDraft[]): ReturnLinePayload[] {
  const out: ReturnLinePayload[] = []
  for (const d of drafts) {
    if (d.quantity.trim() === '') continue
    const q = parseDecimalId(d.quantity)
    if (q === null) continue
    const line: ReturnLinePayload = { purchase_line_id: d.lineId, quantity: q }
    const note = d.note.trim()
    if (note !== '') line.note = note
    out.push(line)
  }
  return out
}

/** Perkiraan nilai retur satu baris (sama dengan database: sisa penuh = sisa nilai, selain itu proporsional). */
export function estimateReturnValue(
  qty: number,
  remaining: number,
  landedTotal: number,
  returnedValue: number,
  qtyTotal: number,
): number {
  if (qty <= 0 || qtyTotal <= 0) return 0
  if (Math.abs(qty - remaining) < 1e-9) return round2(landedTotal - returnedValue)
  return round2((landedTotal * qty) / qtyTotal)
}
