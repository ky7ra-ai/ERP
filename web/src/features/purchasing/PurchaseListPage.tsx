import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, HandCoins, Plus, ReceiptText, X } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import { totalPages } from '@/lib/db'
import { formatDateOnly, formatRupiah } from '@/lib/format'
import { useDebounced, useDocumentTitle } from '@/lib/hooks'
import { cn } from '@/lib/cn'
import { Button } from '@/components/ui/button'
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/components/ui/card'
import { Pagination } from '@/components/ui/table'
import { SearchBox } from '@/features/master/shared'
import { PAGE_SIZE, todayJakarta, usePurchaseList, type PurchaseFilter } from '@/features/purchasing/queries'
import { PAYMENT_TYPE_LABEL, dueInfo, type PaymentType } from '@/features/purchasing/purchase-utils'

const FILTERS: Array<{ value: PurchaseFilter; label: string }> = [
  { value: 'all', label: 'Semua' },
  { value: 'open', label: 'Belum lunas' },
  { value: 'overdue', label: 'Jatuh tempo' },
  { value: 'paid', label: 'Lunas' },
]

export function PurchaseListPage() {
  useDocumentTitle('Pembelian')
  const { can } = useAccess()
  const [params, setParams] = useSearchParams()
  const supplierId = params.get('supplier') ?? ''
  const [filter, setFilter] = useState<PurchaseFilter>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const debounced = useDebounced(search, 300)
  const list = usePurchaseList({ filter, search: debounced, supplierId, page })
  const rows = list.data?.rows ?? []
  const count = list.data?.count ?? 0
  const today = todayJakarta()

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/lainnya" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Lainnya
      </Link>
      <PageHeader
        title="Pembelian"
        description="Faktur pembelian dari supplier. Barang tercatat masuk gudang saat faktur disimpan."
        actions={
          <div className="flex gap-2">
            <Link
              to="/pembelian/utang"
              className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <HandCoins className="size-4" aria-hidden /> Utang
            </Link>
            {can('purchases.post') && (
              <Link
                to="/pembelian/baru"
                className="inline-flex h-10 items-center gap-2 rounded-md bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-400"
              >
                <Plus className="size-4" aria-hidden /> Baru
              </Link>
            )}
          </div>
        }
      />

      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchBox
          value={search}
          onChange={(v) => {
            setSearch(v)
            setPage(1)
          }}
          placeholder="Cari no. pembelian / faktur supplier"
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter status">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => {
                setFilter(f.value)
                setPage(1)
              }}
              className={cn(
                'rounded-full border px-3 py-1 text-sm font-medium',
                filter === f.value ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {supplierId !== '' && (
        <div className="mb-3 flex items-center gap-2 text-sm text-slate-600">
          <Badge tone="blue">Satu supplier</Badge>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setParams({})
              setPage(1)
            }}
          >
            <X className="size-4" aria-hidden /> Hapus filter supplier
          </Button>
        </div>
      )}

      <Card className="overflow-hidden">
        {list.isPending ? (
          <LoadingBlock />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title="Belum ada pembelian"
            description={debounced !== '' || filter !== 'all' || supplierId !== '' ? 'Tidak ada faktur yang cocok dengan filter.' : 'Catat faktur pembelian pertama dari supplier.'}
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => {
              const info = dueInfo(r.balanceDue, r.dueDate, today)
              return (
                <li key={r.id}>
                  <Link to={`/pembelian/${r.id}`} className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-slate-50">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">{r.docNumber}</p>
                      <p className="truncate text-sm text-slate-700">{r.supplierName}</p>
                      <p className="truncate text-xs text-slate-500">
                        {formatDateOnly(r.purchaseDate)} · {PAYMENT_TYPE_LABEL[r.paymentType as PaymentType] ?? r.paymentType}
                        {r.supplierInvoiceNo ? ` · Faktur ${r.supplierInvoiceNo}` : ''}
                        {r.dueDate && r.balanceDue > 0 ? ` · Tempo ${formatDateOnly(r.dueDate)}` : ''}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold tabular-nums text-slate-900">{formatRupiah(r.total)}</p>
                      {r.balanceDue !== 0 && (
                        <p className="text-xs tabular-nums text-slate-500">
                          {r.balanceDue > 0 ? 'Sisa' : 'Lebih'} {formatRupiah(Math.abs(r.balanceDue))}
                        </p>
                      )}
                      <Badge tone={info.tone} className="mt-1">
                        {info.label}
                      </Badge>
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
        <Pagination page={page} pageCount={totalPages(count)} total={count} pageSize={PAGE_SIZE} onPageChange={setPage} />
      </Card>
    </div>
  )
}
