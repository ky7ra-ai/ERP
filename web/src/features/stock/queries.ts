import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { PAGE_SIZE, pageRange, unwrap, unwrapAs } from '@/lib/db'
import { sanitizeSearch } from '@/lib/parse'
import type { Json } from '@/types/database'
import {
  parsePostResult,
  parseStockSummary,
  type LinePayload,
  type PostableDocType,
  type PostResult,
  type StockSummary,
} from '@/features/stock/stock-utils'

export const stockKey = ['stock'] as const
export { PAGE_SIZE }

// --------------------------------------------------------------- stok tersedia

export type StockFilter = 'all' | 'low' | 'out' | 'in'

export interface OverviewArgs {
  warehouseId: string
  search: string
  filter: StockFilter
  page: number
}

export interface OverviewRow {
  productId: string
  sku: string
  name: string
  barcode: string | null
  unitCode: string
  minStock: number
  qty: number
  /** null = tidak berhak melihat nilai/HPP. */
  totalValue: number | null
  avgCost: number | null
}

export function useStockOverview(args: OverviewArgs) {
  return useQuery({
    queryKey: [...stockKey, 'overview', args],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const [from] = pageRange(args.page)
      const rows = unwrap(
        await supabase.rpc('stock_overview', {
          p_warehouse_id: args.warehouseId || undefined,
          p_search: sanitizeSearch(args.search) || undefined,
          p_filter: args.filter,
          p_limit: PAGE_SIZE,
          p_offset: from,
        }),
      )
      const mapped: OverviewRow[] = rows.map((r) => ({
        productId: r.product_id,
        sku: r.sku,
        name: r.name,
        barcode: r.barcode ?? null,
        unitCode: r.unit_code,
        minStock: Number(r.min_stock),
        qty: Number(r.qty),
        totalValue: r.total_value === null || r.total_value === undefined ? null : Number(r.total_value),
        avgCost: r.avg_cost === null || r.avg_cost === undefined ? null : Number(r.avg_cost),
      }))
      return { rows: mapped, total: rows.length > 0 ? Number(rows[0]?.total_count ?? 0) : 0 }
    },
  })
}

export function useStockSummary(warehouseId = '', enabled = true) {
  return useQuery({
    queryKey: [...stockKey, 'summary', warehouseId],
    enabled,
    queryFn: async (): Promise<StockSummary> => {
      const raw = unwrap(await supabase.rpc('stock_summary', { p_warehouse_id: warehouseId || undefined }))
      return parseStockSummary(raw)
    },
  })
}

// ------------------------------------------------------------- buku besar stok

export interface LedgerFilters {
  productId: string
  warehouseId: string
  type: string
  from: string
  to: string
  page: number
}

export interface LedgerRow {
  id: number
  movementType: string
  movementDate: string
  qtyChange: number
  balanceQty: number
  createdAt: string
  documentId: string
  productId: string
  sku: string
  productName: string
  warehouseName: string
  docNumber: string | null
  reason: string | null
  unitCost: number | null
  valueChange: number | null
  balanceValue: number | null
}

interface LedgerRaw {
  id: number
  movement_type: string
  movement_date: string
  qty_change: number | string
  balance_qty: number | string
  created_at: string
  document_id: string
  product_id: string
  products: { sku: string; name: string } | null
  warehouses: { name: string } | null
  stock_documents: { doc_number: string; reason: string | null } | null
  stock_ledger_costs: { unit_cost: number | string; value_change: number | string; balance_value: number | string } | null
}

const LEDGER_SELECT =
  'id,movement_type,movement_date,qty_change,balance_qty,created_at,document_id,product_id,' +
  'products(sku,name),warehouses(name),stock_documents(doc_number,reason),' +
  'stock_ledger_costs(unit_cost,value_change,balance_value)'

export function useLedger(filters: LedgerFilters, enabled = true) {
  return useQuery({
    queryKey: [...stockKey, 'ledger', filters],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const [from, to] = pageRange(filters.page)
      let q = supabase
        .from('stock_ledger')
        .select(LEDGER_SELECT, { count: 'exact' })
        .order('id', { ascending: false })
        .range(from, to)
      if (filters.productId) q = q.eq('product_id', filters.productId)
      if (filters.warehouseId) q = q.eq('warehouse_id', filters.warehouseId)
      if (filters.type) q = q.eq('movement_type', filters.type)
      if (filters.from) q = q.gte('movement_date', filters.from)
      if (filters.to) q = q.lte('movement_date', filters.to)
      const res = await q
      if (res.error) throw res.error
      const raw = (res.data ?? []) as unknown as LedgerRaw[]
      const rows: LedgerRow[] = raw.map((r) => ({
        id: r.id,
        movementType: r.movement_type,
        movementDate: r.movement_date,
        qtyChange: Number(r.qty_change),
        balanceQty: Number(r.balance_qty),
        createdAt: r.created_at,
        documentId: r.document_id,
        productId: r.product_id,
        sku: r.products?.sku ?? '',
        productName: r.products?.name ?? '',
        warehouseName: r.warehouses?.name ?? '',
        docNumber: r.stock_documents?.doc_number ?? null,
        reason: r.stock_documents?.reason ?? null,
        unitCost: r.stock_ledger_costs ? Number(r.stock_ledger_costs.unit_cost) : null,
        valueChange: r.stock_ledger_costs ? Number(r.stock_ledger_costs.value_change) : null,
        balanceValue: r.stock_ledger_costs ? Number(r.stock_ledger_costs.balance_value) : null,
      }))
      return { rows, count: res.count ?? 0 }
    },
  })
}

// ------------------------------------------------------------------- dokumen

export interface StockDocumentDetail {
  id: string
  docNumber: string
  docType: string
  docDate: string
  reason: string | null
  notes: string | null
  createdAt: string
  warehouseName: string
  lines: Array<{
    id: string
    lineNo: number
    sku: string
    name: string
    unitCode: string
    quantity: number
    factor: number
    qtyBase: number
    note: string | null
    unitCost: number | null
  }>
}

interface DocRaw {
  id: string
  doc_number: string
  doc_type: string
  doc_date: string
  reason: string | null
  notes: string | null
  created_at: string
  warehouses: { name: string } | null
}
interface DocLineRaw {
  id: string
  line_no: number
  quantity: number | string
  factor: number | string
  qty_base: number | string
  note: string | null
  products: { sku: string; name: string } | null
  units: { code: string } | null
  stock_line_costs: { unit_cost: number | string } | null
}

export function useStockDocument(id: string | undefined) {
  return useQuery({
    queryKey: [...stockKey, 'document', id],
    enabled: Boolean(id),
    queryFn: async (): Promise<StockDocumentDetail | null> => {
      const docId = id as string
      const [d, l] = await Promise.all([
        supabase
          .from('stock_documents')
          .select('id,doc_number,doc_type,doc_date,reason,notes,created_at,warehouses(name)')
          .eq('id', docId)
          .maybeSingle(),
        supabase
          .from('stock_document_lines')
          .select('id,line_no,quantity,factor,qty_base,note,products(sku,name),units(code),stock_line_costs(unit_cost)')
          .eq('document_id', docId)
          .order('line_no'),
      ])
      if (d.error) throw d.error
      if (l.error) throw l.error
      if (!d.data) return null
      const doc = d.data as unknown as DocRaw
      const lines = (l.data ?? []) as unknown as DocLineRaw[]
      return {
        id: doc.id,
        docNumber: doc.doc_number,
        docType: doc.doc_type,
        docDate: doc.doc_date,
        reason: doc.reason,
        notes: doc.notes,
        createdAt: doc.created_at,
        warehouseName: doc.warehouses?.name ?? '',
        lines: lines.map((x) => ({
          id: x.id,
          lineNo: x.line_no,
          sku: x.products?.sku ?? '',
          name: x.products?.name ?? '',
          unitCode: x.units?.code ?? '',
          quantity: Number(x.quantity),
          factor: Number(x.factor),
          qtyBase: Number(x.qty_base),
          note: x.note,
          unitCost: x.stock_line_costs ? Number(x.stock_line_costs.unit_cost) : null,
        })),
      }
    },
  })
}

export interface PostDocumentInput {
  type: PostableDocType
  warehouseId: string
  lines: LinePayload[]
  docDate: string
  reason: string
  notes: string
  idempotencyKey: string
}

export function usePostStockDocument() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: PostDocumentInput): Promise<PostResult> => {
      const raw = unwrap(
        await supabase.rpc('post_stock_document', {
          p_type: input.type,
          p_warehouse_id: input.warehouseId,
          p_lines: input.lines as unknown as Json,
          p_doc_date: input.docDate || undefined,
          p_reason: input.reason.trim() || undefined,
          p_notes: input.notes.trim() || undefined,
          p_idempotency_key: input.idempotencyKey,
        }),
      )
      return parsePostResult(raw)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: stockKey }),
  })
}

// ------------------------------------------------------------- pemilih produk

export interface ProductPick {
  id: string
  sku: string
  name: string
  barcode: string | null
  baseUnitId: string
  baseUnitCode: string
  units: Array<{ unitId: string; code: string; factor: number }>
}

interface PickRaw {
  id: string
  sku: string
  name: string
  barcode: string | null
  base_unit_id: string
  units: { code: string } | null
  product_units: Array<{ unit_id: string; factor_to_base: number | string; units: { code: string } | null }> | null
}

export async function searchProducts(term: string, limit = 12): Promise<ProductPick[]> {
  const t = sanitizeSearch(term)
  if (t === '') return []
  const res = await supabase
    .from('products')
    .select('id,sku,name,barcode,base_unit_id,units(code),product_units(unit_id,factor_to_base,units(code))')
    .eq('status', 'active')
    .or(`sku.ilike.%${t}%,name.ilike.%${t}%,barcode.ilike.%${t}%`)
    .order('name')
    .limit(limit)
  const raw = unwrapAs<PickRaw[]>(res)
  return raw.map((r) => ({
    id: r.id,
    sku: r.sku,
    name: r.name,
    barcode: r.barcode,
    baseUnitId: r.base_unit_id,
    baseUnitCode: r.units?.code ?? '',
    units: (r.product_units ?? []).map((u) => ({ unitId: u.unit_id, code: u.units?.code ?? '', factor: Number(u.factor_to_base) })),
  }))
}

export function useProductSearch(term: string) {
  const t = term.trim()
  return useQuery({
    queryKey: [...stockKey, 'product-search', t],
    enabled: t.length >= 1,
    placeholderData: keepPreviousData,
    queryFn: () => searchProducts(t),
  })
}

// ---------------------------------------------------------------- stock opname

export interface StocktakeListRow {
  id: string
  docNumber: string
  status: string
  notes: string | null
  createdAt: string
  postedAt: string | null
  warehouseName: string
}

interface StocktakeRaw {
  id: string
  doc_number: string
  status: string
  notes: string | null
  created_at: string
  posted_at: string | null
  document_id?: string | null
  warehouse_id?: string
  warehouses: { name: string } | null
}

export function useStocktakeList(page: number) {
  return useQuery({
    queryKey: [...stockKey, 'stocktakes', page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const [from, to] = pageRange(page)
      const res = await supabase
        .from('stocktakes')
        .select('id,doc_number,status,notes,created_at,posted_at,warehouses(name)', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, to)
      if (res.error) throw res.error
      const raw = (res.data ?? []) as unknown as StocktakeRaw[]
      const rows: StocktakeListRow[] = raw.map((r) => ({
        id: r.id,
        docNumber: r.doc_number,
        status: r.status,
        notes: r.notes,
        createdAt: r.created_at,
        postedAt: r.posted_at,
        warehouseName: r.warehouses?.name ?? '',
      }))
      return { rows, count: res.count ?? 0 }
    },
  })
}

export interface StocktakeLine {
  id: string
  productId: string
  sku: string
  name: string
  unitCode: string
  systemQty: number
  countedQty: number | null
  note: string | null
  balanceAtPost: number | null
  diffQty: number | null
}

export interface StocktakeDetail {
  id: string
  docNumber: string
  status: string
  notes: string | null
  createdAt: string
  postedAt: string | null
  warehouseName: string
  documentId: string | null
  lines: StocktakeLine[]
}

interface StocktakeLineRaw {
  id: string
  product_id: string
  system_qty: number | string
  counted_qty: number | string | null
  note: string | null
  balance_at_post: number | string | null
  diff_qty: number | string | null
  products: { sku: string; name: string; units: { code: string } | null } | null
}

const LINE_CHUNK = 1000

export function useStocktake(id: string | undefined) {
  return useQuery({
    queryKey: [...stockKey, 'stocktake', id],
    enabled: Boolean(id),
    queryFn: async (): Promise<StocktakeDetail | null> => {
      const stId = id as string
      const head = await supabase
        .from('stocktakes')
        .select('id,doc_number,status,notes,created_at,posted_at,document_id,warehouses(name)')
        .eq('id', stId)
        .maybeSingle()
      if (head.error) throw head.error
      if (!head.data) return null
      const h = head.data as unknown as StocktakeRaw

      // PostgREST membatasi 1000 baris per permintaan; ambil bertahap.
      const all: StocktakeLineRaw[] = []
      for (let from = 0; ; from += LINE_CHUNK) {
        const res = await supabase
          .from('stocktake_lines')
          .select('id,product_id,system_qty,counted_qty,note,balance_at_post,diff_qty,products(sku,name,units(code))')
          .eq('stocktake_id', stId)
          .order('id')
          .range(from, from + LINE_CHUNK - 1)
        if (res.error) throw res.error
        const chunk = (res.data ?? []) as unknown as StocktakeLineRaw[]
        all.push(...chunk)
        if (chunk.length < LINE_CHUNK) break
      }

      const lines: StocktakeLine[] = all
        .map((x) => ({
          id: x.id,
          productId: x.product_id,
          sku: x.products?.sku ?? '',
          name: x.products?.name ?? '',
          unitCode: x.products?.units?.code ?? '',
          systemQty: Number(x.system_qty),
          countedQty: x.counted_qty === null ? null : Number(x.counted_qty),
          note: x.note,
          balanceAtPost: x.balance_at_post === null ? null : Number(x.balance_at_post),
          diffQty: x.diff_qty === null ? null : Number(x.diff_qty),
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'id') || a.sku.localeCompare(b.sku))

      return {
        id: h.id,
        docNumber: h.doc_number,
        status: h.status,
        notes: h.notes,
        createdAt: h.created_at,
        postedAt: h.posted_at,
        warehouseName: h.warehouses?.name ?? '',
        documentId: h.document_id ?? null,
        lines,
      }
    },
  })
}

export function useCreateStocktake() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: { warehouseId: string; categoryId: string; notes: string }) =>
      unwrap(
        await supabase.rpc('create_stocktake', {
          p_warehouse_id: input.warehouseId,
          p_category_id: input.categoryId || undefined,
          p_notes: input.notes.trim() || undefined,
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...stockKey, 'stocktakes'] }),
  })
}

export interface CountInput {
  productId: string
  countedQty: number | null
  note: string
}

export function useSaveCounts(stocktakeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (counts: CountInput[]) => {
      const payload = counts.map((c) => ({
        product_id: c.productId,
        counted_qty: c.countedQty,
        note: c.note.trim() === '' ? null : c.note.trim(),
      }))
      return unwrap(await supabase.rpc('save_stocktake_counts', { p_stocktake_id: stocktakeId, p_counts: payload as unknown as Json }))
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...stockKey, 'stocktake', stocktakeId] }),
  })
}

export function usePostStocktake(stocktakeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (notes: string): Promise<PostResult> =>
      parsePostResult(unwrap(await supabase.rpc('post_stocktake', { p_stocktake_id: stocktakeId, p_notes: notes.trim() || undefined }))),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: stockKey }),
  })
}

export function useCancelStocktake(stocktakeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const res = await supabase.rpc('cancel_stocktake', { p_stocktake_id: stocktakeId })
      if (res.error) throw res.error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: stockKey }),
  })
}
