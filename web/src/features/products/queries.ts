import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { PAGE_SIZE, pageRange, unwrapAs } from '@/lib/db'
import { sanitizeSearch } from '@/lib/parse'
import type { PriceChannel, ProductFilters, ProductListRow } from '@/features/products/types'

export const productsKey = ['products'] as const

function isChannel(c: string): c is PriceChannel {
  return c === 'offline' || c === 'shopee' || c === 'tokopedia'
}

/** Id kategori yang ikut difilter (kategori terpilih + turunannya), dihitung pemanggil dari daftar kategori. */
export interface ListQueryArgs extends ProductFilters {
  categoryIds: string[] | null
}

/**
 * Satu halaman produk. Pengetikan ketat supabase-js memvalidasi string `select` (relasi embed)
 * terhadap tipe database saat kompilasi; hasil dipetakan tanpa cast.
 */
export async function fetchProductPage(args: ListQueryArgs, range?: [number, number]) {
  const [from, to] = range ?? pageRange(args.page)
  let q = supabase
    .from('products')
    .select(
      'id,sku,name,barcode,description,status,min_stock,max_stock,units(code),categories(name),brands(name),product_prices(channel,price),product_costs(cost_price)',
      { count: 'exact' },
    )
    .order('name', { ascending: true })
    .order('id', { ascending: true })
    .range(from, to)

  const term = sanitizeSearch(args.search)
  if (term) q = q.or(`sku.ilike.%${term}%,name.ilike.%${term}%,barcode.ilike.%${term}%`)
  if (args.status !== 'all') q = q.eq('status', args.status)
  if (args.categoryIds && args.categoryIds.length > 0) q = q.in('category_id', args.categoryIds)
  if (args.brandId) q = q.eq('brand_id', args.brandId)

  const { data, count, error } = await q
  if (error) throw error

  const rows: ProductListRow[] = (data ?? []).map((r) => {
    const prices: ProductListRow['prices'] = {}
    for (const p of r.product_prices ?? []) if (isChannel(p.channel)) prices[p.channel] = Number(p.price)
    const costRow = Array.isArray(r.product_costs) ? r.product_costs[0] : r.product_costs
    return {
      id: r.id,
      sku: r.sku,
      name: r.name,
      barcode: r.barcode,
      status: r.status,
      minStock: Number(r.min_stock),
      maxStock: r.max_stock === null ? null : Number(r.max_stock),
      description: r.description,
      unitCode: r.units?.code ?? null,
      category: r.categories?.name ?? null,
      brand: r.brands?.name ?? null,
      prices,
      cost: costRow ? Number(costRow.cost_price) : null,
    }
  })
  return { rows, count: count ?? 0 }
}

export function useProductList(args: ListQueryArgs) {
  return useQuery({
    queryKey: [...productsKey, 'list', args],
    placeholderData: keepPreviousData,
    queryFn: () => fetchProductPage(args),
  })
}

export interface ProductDetail {
  product: {
    id: string
    sku: string
    barcode: string | null
    name: string
    description: string | null
    status: string
    category_id: string | null
    brand_id: string | null
    base_unit_id: string
    min_stock: number
    max_stock: number | null
    default_warehouse_id: string | null
    default_location_id: string | null
    main_supplier_id: string | null
    archived_at: string | null
  }
  units: Array<{ id: string; unit_id: string; factor_to_base: number; barcode: string | null }>
  prices: Partial<Record<PriceChannel, number>>
  cost: number | null
  images: Array<{ id: string; storage_path: string; is_primary: boolean; sort_order: number }>
}

export function useProductDetail(id: string | undefined) {
  return useQuery({
    queryKey: [...productsKey, 'detail', id],
    enabled: Boolean(id),
    queryFn: async (): Promise<ProductDetail | null> => {
      const productId = id as string
      const [p, u, pr, c, im] = await Promise.all([
        supabase.from('products').select('*').eq('id', productId).maybeSingle(),
        supabase.from('product_units').select('id,unit_id,factor_to_base,barcode').eq('product_id', productId).order('created_at'),
        supabase.from('product_prices').select('channel,price').eq('product_id', productId),
        supabase.from('product_costs').select('cost_price').eq('product_id', productId).maybeSingle(),
        supabase
          .from('product_images')
          .select('id,storage_path,is_primary,sort_order')
          .eq('product_id', productId)
          .order('sort_order')
          .order('created_at'),
      ])
      if (p.error) throw p.error
      if (!p.data) return null
      if (u.error) throw u.error
      if (pr.error) throw pr.error
      if (c.error) throw c.error
      if (im.error) throw im.error

      const prices: ProductDetail['prices'] = {}
      for (const row of pr.data) if (isChannel(row.channel)) prices[row.channel] = Number(row.price)

      return {
        product: {
          id: p.data.id,
          sku: p.data.sku,
          barcode: p.data.barcode,
          name: p.data.name,
          description: p.data.description,
          status: p.data.status,
          category_id: p.data.category_id,
          brand_id: p.data.brand_id,
          base_unit_id: p.data.base_unit_id,
          min_stock: Number(p.data.min_stock),
          max_stock: p.data.max_stock === null ? null : Number(p.data.max_stock),
          default_warehouse_id: p.data.default_warehouse_id,
          default_location_id: p.data.default_location_id,
          main_supplier_id: p.data.main_supplier_id,
          archived_at: p.data.archived_at,
        },
        units: u.data.map((x) => ({ ...x, factor_to_base: Number(x.factor_to_base) })),
        prices,
        cost: c.data ? Number(c.data.cost_price) : null,
        images: im.data,
      }
    },
  })
}

export interface PriceHistoryRow {
  id: string
  price_type: string
  old_price: number | null
  new_price: number
  reason: string | null
  changed_at: string
}

export function usePriceHistory(productId: string | undefined) {
  return useQuery({
    queryKey: [...productsKey, 'history', productId],
    enabled: Boolean(productId),
    queryFn: async () =>
      unwrapAs<PriceHistoryRow[]>(
        await supabase
          .from('product_price_history')
          .select('id,price_type,old_price,new_price,reason,changed_at')
          .eq('product_id', productId as string)
          .order('changed_at', { ascending: false })
          .limit(20),
      ),
  })
}

/** Pilihan pemasok untuk formulir (aktif saja, maks 1000). */
export function useSupplierOptions(enabled: boolean) {
  return useQuery({
    queryKey: ['master', 'suppliers', 'options'],
    enabled,
    queryFn: async () =>
      unwrapAs<Array<{ id: string; code: string; name: string }>>(
        await supabase.from('suppliers').select('id,code,name').eq('is_active', true).order('name').limit(1000),
      ),
  })
}

/** Lokasi rak aktif milik satu gudang. */
export function useLocationOptions(warehouseId: string) {
  return useQuery({
    queryKey: ['master', 'warehouse_locations', 'options', warehouseId],
    enabled: warehouseId !== '',
    queryFn: async () =>
      unwrapAs<Array<{ id: string; code: string; name: string | null }>>(
        await supabase
          .from('warehouse_locations')
          .select('id,code,name')
          .eq('warehouse_id', warehouseId)
          .eq('is_active', true)
          .order('code'),
      ),
  })
}

export function useSetProductStatus() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (v: { id: string; status: 'active' | 'archived'; reason?: string }) => {
      const { error } = await supabase.rpc('set_product_status', {
        p_product_id: v.id,
        p_status: v.status,
        p_reason: v.reason ?? undefined,
      })
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: productsKey }),
  })
}

export { PAGE_SIZE }
