import { z } from 'zod'
import { parseDecimalId, emptyToNull } from '@/lib/parse'
import { toInputNumber } from '@/lib/format'
import { PRICE_CHANNELS, type PriceChannel } from '@/features/products/types'
import type { ProductDetail } from '@/features/products/queries'

export interface AltUnitValues {
  /** Id baris di database; kosong untuk baris baru. */
  rowId: string
  unitId: string
  factor: string
  barcode: string
}

export interface ProductFormValues {
  sku: string
  name: string
  barcode: string
  description: string
  categoryId: string
  brandId: string
  baseUnitId: string
  minStock: string
  maxStock: string
  warehouseId: string
  locationId: string
  supplierId: string
  priceOffline: string
  priceShopee: string
  priceTokopedia: string
  cost: string
  priceReason: string
  altUnits: AltUnitValues[]
}

export const PRICE_FIELD: Record<PriceChannel, 'priceOffline' | 'priceShopee' | 'priceTokopedia'> = {
  offline: 'priceOffline',
  shopee: 'priceShopee',
  tokopedia: 'priceTokopedia',
}

const BARCODE_RE = /^[A-Za-z0-9._-]{1,64}$/

/** '' → null; selain itu angka (format Indonesia) atau NaN bila tidak terbaca. */
function optionalNumber(s: string): number | null {
  const t = s.trim()
  if (t === '') return null
  const n = parseDecimalId(t)
  return n === null ? Number.NaN : n
}

const SKU_RE = /^[A-Z0-9._/-]{1,50}$/

export const productSchema = z
  .object({
    // Kosong = dibuatkan otomatis oleh database saat produk baru (lihat productEditSchema untuk ubah).
    sku: z
      .string()
      .trim()
      .toUpperCase()
      .refine((v) => v === '' || SKU_RE.test(v), 'SKU 1–50 karakter: huruf besar, angka, titik, garis, garis miring'),
    name: z.string().trim().min(1, 'Nama barang wajib diisi').max(200, 'Maksimal 200 karakter'),
    barcode: z
      .string()
      .trim()
      .refine((v) => v === '' || BARCODE_RE.test(v), 'Barcode 1–64 karakter: huruf, angka, titik, garis'),
    description: z.string().trim().max(2000, 'Maksimal 2000 karakter'),
    categoryId: z.string(),
    brandId: z.string(),
    baseUnitId: z.string().min(1, 'Satuan dasar wajib dipilih'),
    minStock: z.string().trim(),
    maxStock: z.string().trim(),
    warehouseId: z.string(),
    locationId: z.string(),
    supplierId: z.string(),
    priceOffline: z.string().trim(),
    priceShopee: z.string().trim(),
    priceTokopedia: z.string().trim(),
    cost: z.string().trim(),
    priceReason: z.string().trim().max(300, 'Maksimal 300 karakter'),
    altUnits: z.array(
      z.object({
        rowId: z.string(),
        unitId: z.string(),
        factor: z.string().trim(),
        barcode: z.string().trim(),
      }),
    ),
  })
  .superRefine((v, ctx) => {
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message })

    const min = optionalNumber(v.minStock)
    const max = optionalNumber(v.maxStock)
    if (min !== null && (Number.isNaN(min) || min < 0)) issue(['minStock'], 'Isi angka, tidak boleh negatif')
    if (max !== null && (Number.isNaN(max) || max < 0)) issue(['maxStock'], 'Isi angka, tidak boleh negatif')
    if (min !== null && max !== null && !Number.isNaN(min) && !Number.isNaN(max) && max < min) {
      issue(['maxStock'], 'Stok maksimum tidak boleh lebih kecil dari stok minimum')
    }

    for (const field of ['priceOffline', 'priceShopee', 'priceTokopedia', 'cost'] as const) {
      const n = optionalNumber(v[field])
      if (n !== null && (Number.isNaN(n) || n < 0)) issue([field], 'Isi angka, tidak boleh negatif')
    }

    if (v.locationId !== '' && v.warehouseId === '') issue(['locationId'], 'Pilih gudang terlebih dahulu')

    const seenUnits = new Set<string>()
    const seenBarcodes = new Set<string>()
    if (v.barcode !== '') seenBarcodes.add(v.barcode.toLowerCase())
    v.altUnits.forEach((u, i) => {
      if (u.unitId === '') issue(['altUnits', i, 'unitId'], 'Pilih satuan')
      else if (u.unitId === v.baseUnitId) issue(['altUnits', i, 'unitId'], 'Tidak boleh sama dengan satuan dasar')
      else if (seenUnits.has(u.unitId)) issue(['altUnits', i, 'unitId'], 'Satuan ini sudah ditambahkan')
      seenUnits.add(u.unitId)

      const f = optionalNumber(u.factor)
      if (f === null || Number.isNaN(f) || f <= 0) issue(['altUnits', i, 'factor'], 'Isi angka lebih dari 0')

      if (u.barcode !== '') {
        if (!BARCODE_RE.test(u.barcode)) issue(['altUnits', i, 'barcode'], 'Barcode tidak valid')
        else if (seenBarcodes.has(u.barcode.toLowerCase())) issue(['altUnits', i, 'barcode'], 'Barcode ganda di formulir ini')
        seenBarcodes.add(u.barcode.toLowerCase())
      }
    })
  })

/** Saat mengubah produk, SKU wajib ada (SKU otomatis hanya untuk produk baru). */
export const productEditSchema = productSchema.superRefine((v, ctx) => {
  if (v.sku === '') ctx.addIssue({ code: 'custom', path: ['sku'], message: 'SKU wajib diisi' })
})

export function emptyFormValues(defaults: Partial<Pick<ProductFormValues, 'baseUnitId' | 'warehouseId'>> = {}): ProductFormValues {
  return {
    sku: '',
    name: '',
    barcode: '',
    description: '',
    categoryId: '',
    brandId: '',
    baseUnitId: defaults.baseUnitId ?? '',
    minStock: '',
    maxStock: '',
    warehouseId: defaults.warehouseId ?? '',
    locationId: '',
    supplierId: '',
    priceOffline: '',
    priceShopee: '',
    priceTokopedia: '',
    cost: '',
    priceReason: '',
    altUnits: [],
  }
}

export function formValuesFromDetail(d: ProductDetail): ProductFormValues {
  const p = d.product
  return {
    sku: p.sku,
    name: p.name,
    barcode: p.barcode ?? '',
    description: p.description ?? '',
    categoryId: p.category_id ?? '',
    brandId: p.brand_id ?? '',
    baseUnitId: p.base_unit_id,
    minStock: toInputNumber(p.min_stock),
    maxStock: toInputNumber(p.max_stock),
    warehouseId: p.default_warehouse_id ?? '',
    locationId: p.default_location_id ?? '',
    supplierId: p.main_supplier_id ?? '',
    priceOffline: toInputNumber(d.prices.offline),
    priceShopee: toInputNumber(d.prices.shopee),
    priceTokopedia: toInputNumber(d.prices.tokopedia),
    cost: toInputNumber(d.cost),
    priceReason: '',
    altUnits: d.units.map((u) => ({
      rowId: u.id,
      unitId: u.unit_id,
      factor: toInputNumber(u.factor_to_base),
      barcode: u.barcode ?? '',
    })),
  }
}

/** Kolom tabel `products` yang dikirim saat menyimpan. Satuan dasar hanya disertakan saat membuat. */
export function buildProductRow(v: ProductFormValues, mode: 'create' | 'edit'): Record<string, unknown> {
  const row: Record<string, unknown> = {
    name: v.name.trim(),
    barcode: emptyToNull(v.barcode),
    description: emptyToNull(v.description),
    category_id: emptyToNull(v.categoryId),
    brand_id: emptyToNull(v.brandId),
    min_stock: optionalNumber(v.minStock) ?? 0,
    max_stock: optionalNumber(v.maxStock),
    default_warehouse_id: emptyToNull(v.warehouseId),
    default_location_id: v.warehouseId === '' ? null : emptyToNull(v.locationId),
    main_supplier_id: emptyToNull(v.supplierId),
  }
  if (mode === 'create') row.base_unit_id = v.baseUnitId
  // SKU kosong pada produk baru tidak dikirim sama sekali agar trigger database membuatkannya.
  const sku = v.sku.trim().toUpperCase()
  if (sku !== '' || mode === 'edit') row.sku = sku
  return row
}

export interface PriceDiff {
  /** Hanya kanal yang berubah/baru diisi. */
  prices: Partial<Record<PriceChannel, number>>
  /** undefined = tidak berubah. */
  cost: number | undefined
  changed: boolean
}

/**
 * Membandingkan isian harga dengan nilai tersimpan. Kolom dikosongkan tidak menghapus harga
 * (RPC tidak mendukung penghapusan), sehingga dianggap "tidak diubah".
 */
export function diffPrices(
  v: ProductFormValues,
  initial: { prices: Partial<Record<PriceChannel, number>>; cost: number | null },
  includeCost: boolean,
): PriceDiff {
  const prices: PriceDiff['prices'] = {}
  for (const { key } of PRICE_CHANNELS) {
    const n = optionalNumber(v[PRICE_FIELD[key]])
    if (n === null || Number.isNaN(n)) continue
    if (initial.prices[key] !== n) prices[key] = n
  }
  let cost: number | undefined
  if (includeCost) {
    const n = optionalNumber(v.cost)
    if (n !== null && !Number.isNaN(n) && initial.cost !== n) cost = n
  }
  return { prices, cost, changed: Object.keys(prices).length > 0 || cost !== undefined }
}

export interface UnitDiff {
  insert: Array<{ unit_id: string; factor_to_base: number; barcode: string | null }>
  update: Array<{ id: string; unit_id: string; factor_to_base: number; barcode: string | null }>
  deleteIds: string[]
}

export function diffUnits(rows: AltUnitValues[], existing: ProductDetail['units']): UnitDiff {
  const out: UnitDiff = { insert: [], update: [], deleteIds: [] }
  const byId = new Map(existing.map((e) => [e.id, e]))
  const keptIds = new Set<string>()

  for (const r of rows) {
    const factor = optionalNumber(r.factor)
    if (factor === null || Number.isNaN(factor)) continue
    const next = { unit_id: r.unitId, factor_to_base: factor, barcode: emptyToNull(r.barcode) }
    const old = r.rowId ? byId.get(r.rowId) : undefined
    if (!old) {
      out.insert.push(next)
      continue
    }
    keptIds.add(old.id)
    if (old.unit_id !== next.unit_id || old.factor_to_base !== next.factor_to_base || (old.barcode ?? null) !== next.barcode) {
      out.update.push({ id: old.id, ...next })
    }
  }
  for (const e of existing) if (!keptIds.has(e.id)) out.deleteIds.push(e.id)
  return out
}
