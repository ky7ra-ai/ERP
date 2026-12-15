import { Link } from 'react-router-dom'
import { ArrowLeft, HandCoins } from 'lucide-react'
import { formatDateOnly, formatRupiah } from '@/lib/format'
import { useDocumentTitle } from '@/lib/hooks'
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/components/ui/card'
import { todayJakarta, useSupplierPayables } from '@/features/purchasing/queries'
import { dueInfo } from '@/features/purchasing/purchase-utils'

export function PayablesPage() {
  useDocumentTitle('Utang supplier')
  const query = useSupplierPayables()
  const rows = query.data ?? []
  const today = todayJakarta()
  const total = rows.reduce((s, r) => s + r.balanceDue, 0)
  const overdue = rows.reduce((s, r) => s + r.overdueAmount, 0)

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/pembelian" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Pembelian
      </Link>
      <PageHeader title="Utang supplier" description="Sisa utang per supplier setelah retur dan pembayaran." />

      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 p-4 text-white shadow-md shadow-brand-500/20">
          <p className="text-sm text-brand-100">Total utang</p>
          <p className="mt-1 truncate text-xl font-semibold tabular-nums">{formatRupiah(total)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-sm text-slate-600">Sudah jatuh tempo</p>
          <p className={`mt-1 truncate text-xl font-semibold tabular-nums ${overdue > 0 ? 'text-red-600' : 'text-slate-900'}`}>{formatRupiah(overdue)}</p>
        </div>
      </div>

      <Card className="overflow-hidden">
        {query.isPending ? (
          <LoadingBlock />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={HandCoins} title="Tidak ada utang" description="Semua faktur pembelian sudah lunas." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => {
              const info = r.balanceDue > 0 && r.nextDueDate ? dueInfo(r.balanceDue, r.nextDueDate, today) : null
              return (
                <li key={r.supplierId}>
                  <Link to={`/pembelian?supplier=${r.supplierId}`} className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-slate-50">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">{r.name}</p>
                      <p className="text-xs text-slate-500">
                        {r.purchaseCount} faktur · pembelian {formatRupiah(r.totalPurchases)}
                        {r.totalReturns > 0 ? ` · retur ${formatRupiah(r.totalReturns)}` : ''}
                      </p>
                      {r.nextDueDate && r.balanceDue > 0 && <p className="text-xs text-slate-500">Tempo terdekat {formatDateOnly(r.nextDueDate)}</p>}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={`text-sm font-semibold tabular-nums ${r.balanceDue < 0 ? 'text-sky-700' : 'text-slate-900'}`}>
                        {r.balanceDue < 0 ? '−' : ''}
                        {formatRupiah(Math.abs(r.balanceDue))}
                      </p>
                      {r.balanceDue < 0 && <p className="text-xs text-sky-700">Lebih bayar</p>}
                      {r.overdueAmount > 0 && <p className="text-xs text-red-600 tabular-nums">Terlambat {formatRupiah(r.overdueAmount)}</p>}
                      {info && r.overdueAmount === 0 && (
                        <Badge tone={info.tone} className="mt-1">
                          {info.label}
                        </Badge>
                      )}
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}
