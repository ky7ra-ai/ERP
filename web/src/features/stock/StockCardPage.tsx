import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, History } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { totalPages } from '@/lib/db'
import { formatNumber, formatRupiah } from '@/lib/format'
import { useDocumentTitle } from '@/lib/hooks'
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/components/ui/card'
import { Select } from '@/components/ui/form'
import { Pagination } from '@/components/ui/table'
import { useMasterList } from '@/features/master/crud'
import { LedgerList } from '@/features/stock/LedgerList'
import { PAGE_SIZE, stockKey, useLedger } from '@/features/stock/queries'
import type { Tables } from '@/types/database'

/** Kartu stok satu produk: semua mutasi, saldo berjalan, dan (bila berhak) biaya per mutasi. */
export function StockCardPage() {
  const { productId = '' } = useParams()
  const [warehouseId, setWarehouseId] = useState('')
  const [page, setPage] = useState(1)
  const warehouses = useMasterList<Tables<'warehouses'>>('warehouses', 'name')

  const product = useQuery({
    queryKey: [...stockKey, 'card-product', productId],
    enabled: productId !== '',
    queryFn: async () => {
      const res = await supabase.from('products').select('id,sku,name,units(code)').eq('id', productId).maybeSingle()
      if (res.error) throw res.error
      return res.data as unknown as { id: string; sku: string; name: string; units: { code: string } | null } | null
    },
  })
  useDocumentTitle(product.data ? `Kartu stok · ${product.data.name}` : 'Kartu stok')

  // Saldo & nilai saat ini dibaca langsung dari tabel saldo produk ini (nilai hanya terbaca bila berhak).
  const current = useQuery({
    queryKey: [...stockKey, 'card-balance', productId, warehouseId],
    enabled: productId !== '',
    queryFn: async () => {
      let b = supabase.from('stock_balances').select('qty').eq('product_id', productId)
      let c = supabase.from('stock_balance_costs').select('total_value').eq('product_id', productId)
      if (warehouseId) {
        b = b.eq('warehouse_id', warehouseId)
        c = c.eq('warehouse_id', warehouseId)
      }
      const [qb, qc] = await Promise.all([b, c])
      if (qb.error) throw qb.error
      if (qc.error) throw qc.error
      const qty = (qb.data ?? []).reduce((a, r) => a + Number(r.qty), 0)
      const hasCost = (qc.data ?? []).length > 0
      const value = hasCost ? (qc.data ?? []).reduce((a, r) => a + Number(r.total_value), 0) : null
      return { qty, totalValue: value, avgCost: value !== null && qty > 0 ? value / qty : null }
    },
  })
  const now = current.data

  const ledger = useLedger({ productId, warehouseId, type: '', from: '', to: '', page }, productId !== '')
  const rows = ledger.data?.rows ?? []
  const count = ledger.data?.count ?? 0

  if (product.isPending) return <LoadingBlock />
  if (product.isError) return <ErrorState error={product.error} onRetry={() => void product.refetch()} />
  if (!product.data) return <EmptyState title="Produk tidak ditemukan" description="Produk tidak ada atau Anda tidak berwenang melihatnya." />

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/stok/tersedia" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Stok tersedia
      </Link>
      <PageHeader title={product.data.name} description={`Kartu stok · ${product.data.sku}`} />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
          <p className="text-xs text-slate-500">Stok saat ini</p>
          <p className="mt-1 text-lg font-semibold tabular-nums">
            {formatNumber(now?.qty ?? 0)} <span className="text-sm font-normal text-slate-500">{product.data.units?.code}</span>
          </p>
        </div>
        {now?.avgCost !== null && now?.avgCost !== undefined && (
          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
            <p className="text-xs text-slate-500">HPP rata-rata</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{formatRupiah(now.avgCost)}</p>
          </div>
        )}
        {now?.totalValue !== null && now?.totalValue !== undefined && (
          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
            <p className="text-xs text-slate-500">Nilai persediaan</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{formatRupiah(now.totalValue)}</p>
          </div>
        )}
      </div>

      <Select
        aria-label="Gudang"
        value={warehouseId}
        onChange={(e) => {
          setWarehouseId(e.target.value)
          setPage(1)
        }}
        className="mb-3 sm:max-w-56"
      >
        <option value="">Semua gudang</option>
        {(warehouses.data ?? []).map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </Select>

      <Card className="overflow-hidden">
        {ledger.isPending ? (
          <LoadingBlock />
        ) : ledger.isError ? (
          <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={History} title="Belum ada mutasi" description="Mutasi muncul setelah ada saldo awal, stok masuk/keluar, atau penjualan." />
        ) : (
          <LedgerList rows={rows} showProduct={false} />
        )}
        <Pagination page={page} pageCount={totalPages(count)} total={count} pageSize={PAGE_SIZE} onPageChange={setPage} />
      </Card>
    </div>
  )
}
