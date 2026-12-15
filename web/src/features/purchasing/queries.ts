import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { PAGE_SIZE, pageRange, unwrap } from '@/lib/db'
import { sanitizeSearch } from '@/lib/parse'
import type { Json } from '@/types/database'
import { stockKey } from '@/features/stock/queries'
import {
  parsePurchaseResult,
  parseReturnResult,
  type PayMethod,
  type PaymentType,
  type PurchaseLinePayload,
  type PurchaseResult,
  type ReturnLinePayload,
  type ReturnResult,
} from '@/features/purchasing/purchase-utils'

export const purchaseKey = ['purchases'] as const
export { PAGE_SIZE }

export function todayJakarta(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
}

// ---------------------------------------------------------------------- daftar

export type PurchaseFilter = 'all' | 'open' | 'overdue' | 'paid'

export interface PurchaseListArgs {
  filter: PurchaseFilter
  search: string
  supplierId: string
  page: number
}

export interface PurchaseListRow {
  id: string
  docNumber: string
  purchaseDate: string
  dueDate: string | null
  supplierInvoiceNo: string | null
  paymentType: string
  total: number
  paidAmount: number
  returnedAmount: number
  balanceDue: number
  supplierName: string
}

interface ListRaw {
  id: string
  doc_number: string
  purchase_date: string
  due_date: string | null
  supplier_invoice_no: string | null
  payment_type: string
  total: number | string
  paid_amount: number | string
  returned_amount: number | string
  balance_due: number | string
  suppliers: { name: string } | null
}

const LIST_SELECT =
  'id,doc_number,purchase_date,due_date,supplier_invoice_no,payment_type,total,paid_amount,returned_amount,balance_due,suppliers(name)'

export function usePurchaseList(args: PurchaseListArgs) {
  return useQuery({
    queryKey: [...purchaseKey, 'list', args],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const [from, to] = pageRange(args.page)
      let q = supabase
        .from('purchases')
        .select(LIST_SELECT, { count: 'exact' })
        .order('purchase_date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(from, to)
      if (args.supplierId) q = q.eq('supplier_id', args.supplierId)
      if (args.filter === 'open') q = q.gt('balance_due', 0)
      else if (args.filter === 'overdue') q = q.gt('balance_due', 0).lt('due_date', todayJakarta())
      else if (args.filter === 'paid') q = q.lte('balance_due', 0)
      const term = sanitizeSearch(args.search)
      if (term !== '') q = q.or(`doc_number.ilike.%${term}%,supplier_invoice_no.ilike.%${term}%`)
      const res = await q
      if (res.error) throw res.error
      const raw = (res.data ?? []) as unknown as ListRaw[]
      const rows: PurchaseListRow[] = raw.map((r) => ({
        id: r.id,
        docNumber: r.doc_number,
        purchaseDate: r.purchase_date,
        dueDate: r.due_date,
        supplierInvoiceNo: r.supplier_invoice_no,
        paymentType: r.payment_type,
        total: Number(r.total),
        paidAmount: Number(r.paid_amount),
        returnedAmount: Number(r.returned_amount),
        balanceDue: Number(r.balance_due),
        supplierName: r.suppliers?.name ?? '',
      }))
      return { rows, count: res.count ?? 0 }
    },
  })
}

// ---------------------------------------------------------------------- detail

export interface PurchaseDetail {
  id: string
  docNumber: string
  purchaseDate: string
  dueDate: string | null
  supplierId: string
  supplierName: string
  warehouseName: string
  supplierInvoiceNo: string | null
  paymentType: string
  subtotal: number
  discountAmount: number
  otherCost: number
  total: number
  paidAmount: number
  returnedAmount: number
  balanceDue: number
  notes: string | null
  createdAt: string
  stockDocumentId: string | null
  lines: PurchaseDetailLine[]
  payments: PurchasePayment[]
  returns: PurchaseReturnRow[]
}

export interface PurchaseDetailLine {
  id: string
  lineNo: number
  productId: string
  sku: string
  name: string
  unitCode: string
  quantity: number
  factor: number
  qtyBase: number
  unitPrice: number
  discountAmount: number
  lineTotal: number
  landedTotal: number
  returnedQtyBase: number
  returnedValue: number
  note: string | null
}

export interface PurchasePayment {
  id: string
  docNumber: string
  amount: number
  method: string
  paidDate: string
  reference: string | null
  notes: string | null
  createdAt: string
  voidedAt: string | null
  voidReason: string | null
}

export interface PurchaseReturnRow {
  id: string
  docNumber: string
  returnDate: string
  reason: string
  totalAmount: number
  stockDocumentId: string | null
}

interface HeadRaw {
  id: string
  doc_number: string
  purchase_date: string
  due_date: string | null
  supplier_id: string
  supplier_invoice_no: string | null
  payment_type: string
  subtotal: number | string
  discount_amount: number | string
  other_cost: number | string
  total: number | string
  paid_amount: number | string
  returned_amount: number | string
  balance_due: number | string
  notes: string | null
  created_at: string
  stock_document_id: string | null
  suppliers: { name: string } | null
  warehouses: { name: string } | null
}

interface LineRaw {
  id: string
  line_no: number
  product_id: string
  quantity: number | string
  factor: number | string
  qty_base: number | string
  unit_price: number | string
  discount_amount: number | string
  line_total: number | string
  landed_total: number | string
  returned_qty_base: number | string
  returned_value: number | string
  note: string | null
  products: { sku: string; name: string } | null
  units: { code: string } | null
}

interface PayRaw {
  id: string
  doc_number: string
  amount: number | string
  method: string
  paid_date: string
  reference: string | null
  notes: string | null
  created_at: string
  voided_at: string | null
  void_reason: string | null
}

interface RetRaw {
  id: string
  doc_number: string
  return_date: string
  reason: string
  total_amount: number | string
  stock_document_id: string | null
}

export function usePurchase(id: string | undefined) {
  return useQuery({
    queryKey: [...purchaseKey, 'detail', id],
    enabled: Boolean(id),
    queryFn: async (): Promise<PurchaseDetail | null> => {
      const pid = id as string
      const [h, l, p, r] = await Promise.all([
        supabase
          .from('purchases')
          .select(
            'id,doc_number,purchase_date,due_date,supplier_id,supplier_invoice_no,payment_type,subtotal,discount_amount,other_cost,total,paid_amount,returned_amount,balance_due,notes,created_at,stock_document_id,suppliers(name),warehouses(name)',
          )
          .eq('id', pid)
          .maybeSingle(),
        supabase
          .from('purchase_lines')
          .select(
            'id,line_no,product_id,quantity,factor,qty_base,unit_price,discount_amount,line_total,landed_total,returned_qty_base,returned_value,note,products(sku,name),units(code)',
          )
          .eq('purchase_id', pid)
          .order('line_no'),
        supabase
          .from('purchase_payments')
          .select('id,doc_number,amount,method,paid_date,reference,notes,created_at,voided_at,void_reason')
          .eq('purchase_id', pid)
          .order('created_at'),
        supabase
          .from('purchase_returns')
          .select('id,doc_number,return_date,reason,total_amount,stock_document_id')
          .eq('purchase_id', pid)
          .order('created_at'),
      ])
      if (h.error) throw h.error
      if (l.error) throw l.error
      if (p.error) throw p.error
      if (r.error) throw r.error
      if (!h.data) return null
      const head = h.data as unknown as HeadRaw
      return {
        id: head.id,
        docNumber: head.doc_number,
        purchaseDate: head.purchase_date,
        dueDate: head.due_date,
        supplierId: head.supplier_id,
        supplierName: head.suppliers?.name ?? '',
        warehouseName: head.warehouses?.name ?? '',
        supplierInvoiceNo: head.supplier_invoice_no,
        paymentType: head.payment_type,
        subtotal: Number(head.subtotal),
        discountAmount: Number(head.discount_amount),
        otherCost: Number(head.other_cost),
        total: Number(head.total),
        paidAmount: Number(head.paid_amount),
        returnedAmount: Number(head.returned_amount),
        balanceDue: Number(head.balance_due),
        notes: head.notes,
        createdAt: head.created_at,
        stockDocumentId: head.stock_document_id,
        lines: ((l.data ?? []) as unknown as LineRaw[]).map((x) => ({
          id: x.id,
          lineNo: x.line_no,
          productId: x.product_id,
          sku: x.products?.sku ?? '',
          name: x.products?.name ?? '',
          unitCode: x.units?.code ?? '',
          quantity: Number(x.quantity),
          factor: Number(x.factor),
          qtyBase: Number(x.qty_base),
          unitPrice: Number(x.unit_price),
          discountAmount: Number(x.discount_amount),
          lineTotal: Number(x.line_total),
          landedTotal: Number(x.landed_total),
          returnedQtyBase: Number(x.returned_qty_base),
          returnedValue: Number(x.returned_value),
          note: x.note,
        })),
        payments: ((p.data ?? []) as unknown as PayRaw[]).map((x) => ({
          id: x.id,
          docNumber: x.doc_number,
          amount: Number(x.amount),
          method: x.method,
          paidDate: x.paid_date,
          reference: x.reference,
          notes: x.notes,
          createdAt: x.created_at,
          voidedAt: x.voided_at,
          voidReason: x.void_reason,
        })),
        returns: ((r.data ?? []) as unknown as RetRaw[]).map((x) => ({
          id: x.id,
          docNumber: x.doc_number,
          returnDate: x.return_date,
          reason: x.reason,
          totalAmount: Number(x.total_amount),
          stockDocumentId: x.stock_document_id,
        })),
      }
    },
  })
}

// --------------------------------------------------------------- utang supplier

export interface PayableRow {
  supplierId: string
  code: string
  name: string
  purchaseCount: number
  totalPurchases: number
  totalReturns: number
  totalPaid: number
  balanceDue: number
  overdueAmount: number
  nextDueDate: string | null
}

export function useSupplierPayables(enabled = true) {
  return useQuery({
    queryKey: [...purchaseKey, 'payables'],
    enabled,
    queryFn: async (): Promise<PayableRow[]> => {
      const rows = unwrap(await supabase.rpc('supplier_payables'))
      return rows.map((r) => ({
        supplierId: r.supplier_id,
        code: r.code,
        name: r.name,
        purchaseCount: Number(r.purchase_count),
        totalPurchases: Number(r.total_purchases),
        totalReturns: Number(r.total_returns),
        totalPaid: Number(r.total_paid),
        balanceDue: Number(r.balance_due),
        overdueAmount: Number(r.overdue_amount),
        nextDueDate: r.next_due_date ?? null,
      }))
    },
  })
}

// ------------------------------------------------------------------- mutasi

export interface PostPurchaseInput {
  supplierId: string
  warehouseId: string
  lines: PurchaseLinePayload[]
  purchaseDate: string
  paymentType: PaymentType
  dueDate: string
  supplierInvoiceNo: string
  discount: number
  otherCost: number
  paidAmount: number
  payMethod: PayMethod | ''
  notes: string
  idempotencyKey: string
}

export function usePostPurchase() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (i: PostPurchaseInput): Promise<PurchaseResult> =>
      parsePurchaseResult(
        unwrap(
          await supabase.rpc('post_purchase', {
            p_supplier_id: i.supplierId,
            p_warehouse_id: i.warehouseId,
            p_lines: i.lines as unknown as Json,
            p_purchase_date: i.purchaseDate || undefined,
            p_payment_type: i.paymentType,
            p_due_date: i.paymentType === 'credit' && i.dueDate !== '' ? i.dueDate : undefined,
            p_supplier_invoice_no: i.supplierInvoiceNo.trim() || undefined,
            p_discount: i.discount,
            p_other_cost: i.otherCost,
            p_paid_amount: i.paymentType === 'credit' ? i.paidAmount : undefined,
            p_payment_method: i.payMethod || undefined,
            p_notes: i.notes.trim() || undefined,
            p_idempotency_key: i.idempotencyKey,
          }),
        ),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: purchaseKey })
      void queryClient.invalidateQueries({ queryKey: stockKey })
    },
  })
}

export interface PaymentInput {
  purchaseId: string
  amount: number
  method: PayMethod
  paidDate: string
  reference: string
  notes: string
  idempotencyKey: string
}

export function useRecordPayment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (i: PaymentInput) =>
      unwrap(
        await supabase.rpc('record_purchase_payment', {
          p_purchase_id: i.purchaseId,
          p_amount: i.amount,
          p_method: i.method,
          p_paid_date: i.paidDate || undefined,
          p_reference: i.reference.trim() || undefined,
          p_notes: i.notes.trim() || undefined,
          p_idempotency_key: i.idempotencyKey,
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: purchaseKey }),
  })
}

export function useVoidPayment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (i: { paymentId: string; reason: string }) => {
      const res = await supabase.rpc('void_purchase_payment', { p_payment_id: i.paymentId, p_reason: i.reason.trim() })
      if (res.error) throw res.error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: purchaseKey }),
  })
}

export interface ReturnInput {
  purchaseId: string
  lines: ReturnLinePayload[]
  returnDate: string
  reason: string
  notes: string
  idempotencyKey: string
}

export function usePostReturn() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (i: ReturnInput): Promise<ReturnResult> =>
      parseReturnResult(
        unwrap(
          await supabase.rpc('post_purchase_return', {
            p_purchase_id: i.purchaseId,
            p_lines: i.lines as unknown as Json,
            p_return_date: i.returnDate || undefined,
            p_reason: i.reason.trim(),
            p_notes: i.notes.trim() || undefined,
            p_idempotency_key: i.idempotencyKey,
          }),
        ),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: purchaseKey })
      void queryClient.invalidateQueries({ queryKey: stockKey })
    },
  })
}
