import { supabase } from '@/lib/supabase'
import {
  buildProductRow,
  diffPrices,
  diffUnits,
  type AltUnitValues,
  type ProductFormValues,
} from '@/features/products/product-form'
import type { ProductDetail } from '@/features/products/queries'
import { toUserMessage } from '@/lib/errors'
import { emptyToNull } from '@/lib/parse'

const NO_ROWS = 'Produk tidak ditemukan atau Anda tidak berwenang mengubahnya.'

export interface SavePermissions {
  /** products.price_update */
  canPrice: boolean
  /** inventory.view_cost + products.price_update */
  canCost: boolean
  /** products.update (untuk satuan alternatif pada produk yang sudah ada) */
  canUpdate: boolean
}

export interface SaveResult {
  id: string
  /** Langkah sekunder yang gagal setelah produk tersimpan; pesan sudah dalam bahasa Indonesia. */
  warnings: string[]
}

async function savePrices(
  productId: string,
  values: ProductFormValues,
  initial: Pick<ProductDetail, 'prices' | 'cost'>,
  perms: SavePermissions,
): Promise<void> {
  if (!perms.canPrice) return
  const diff = diffPrices(values, initial, perms.canCost)
  if (!diff.changed) return
  const { error } = await supabase.rpc('update_product_prices', {
    p_product_id: productId,
    p_prices: diff.prices,
    p_cost: diff.cost,
    p_reason: emptyToNull(values.priceReason) ?? undefined,
  })
  if (error) throw error
}

async function saveUnits(
  productId: string,
  companyId: string,
  rows: AltUnitValues[],
  existing: ProductDetail['units'],
): Promise<void> {
  const diff = diffUnits(rows, existing)

  // Hapus dulu agar satuan yang dipindah ke baris lain tidak bentrok dengan batas unik (produk, satuan).
  if (diff.deleteIds.length > 0) {
    const { error } = await supabase.from('product_units').delete().in('id', diff.deleteIds).eq('product_id', productId)
    if (error) throw error
  }
  for (const u of diff.update) {
    const { error } = await supabase
      .from('product_units')
      .update({ unit_id: u.unit_id, factor_to_base: u.factor_to_base, barcode: u.barcode })
      .eq('id', u.id)
      .eq('product_id', productId)
    if (error) throw error
  }
  if (diff.insert.length > 0) {
    const { error } = await supabase
      .from('product_units')
      .insert(diff.insert.map((u) => ({ ...u, product_id: productId, company_id: companyId })))
    if (error) throw error
  }
}

async function attempt(label: string, warnings: string[], fn: () => Promise<void>) {
  try {
    await fn()
  } catch (e) {
    warnings.push(`${label}: ${toUserMessage(e)}`)
  }
}

export async function createProduct(
  companyId: string,
  values: ProductFormValues,
  perms: SavePermissions,
): Promise<SaveResult> {
  const row = { ...buildProductRow(values, 'create'), company_id: companyId }
  const inserted = await supabase
    .from('products')
    .insert(row as never)
    .select('id')
    .single()
  if (inserted.error) throw inserted.error
  const id = inserted.data.id

  // Produk sudah ada; kegagalan berikutnya dilaporkan sebagai peringatan dan dapat diulang dari halaman ubah.
  const warnings: string[] = []
  await attempt('Harga belum tersimpan', warnings, () => savePrices(id, values, { prices: {}, cost: null }, perms))
  if (values.altUnits.length > 0) {
    await attempt('Satuan alternatif belum tersimpan', warnings, () => saveUnits(id, companyId, values.altUnits, []))
  }
  return { id, warnings }
}

export async function updateProduct(
  companyId: string,
  detail: ProductDetail,
  values: ProductFormValues,
  perms: SavePermissions,
): Promise<SaveResult> {
  const id = detail.product.id
  if (perms.canUpdate) {
    const rows = await supabase
      .from('products')
      .update(buildProductRow(values, 'edit') as never)
      .eq('id', id)
      .select('id')
    if (rows.error) throw rows.error
    if (rows.data.length === 0) throw new Error(NO_ROWS)
  }

  const warnings: string[] = []
  await attempt('Harga belum tersimpan', warnings, () => savePrices(id, values, detail, perms))
  if (perms.canUpdate) {
    await attempt('Satuan alternatif belum tersimpan', warnings, () =>
      saveUnits(id, companyId, values.altUnits, detail.units),
    )
  }
  return { id, warnings }
}
