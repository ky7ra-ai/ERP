import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Boxes, PackageMinus, PackagePlus, Search } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import { cn } from '@/lib/cn'
import { totalPages } from '@/lib/db'
import { formatNumber, formatRupiah } from '@/lib/format'
import { useDebounced, useDocumentTitle } from '@/lib/hooks'
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/components/ui/card'
import { Select } from '@/components/ui/form'
import { Pagination } from '@/components/ui/table'
import { useMasterList } from '@/features/master/crud'
import { SearchBox } from '@/features/master/shared'
import { PAGE_SIZE, useStockOverview, useStockSummary, type StockFilter } from '@/features/stock/queries'
import { STOCK_LEVEL_LABEL, stockLevel } from '@/features/stock/stock-utils'
import type { Tables } from '@/types/database'

const FILTERS: Array<{ key: StockFilter; label: string }> = [
  { key: 'all', label: 'Semua' },
  { key: 'in', label: 'Tersedia' },
  { key: 'low', label: 'Menipis' },
  { key: 'out', label: 'Habis' },
]

const LEVEL_TONE = { out: 'red', low: 'amber', ok: 'green' } as const

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'amber' | 'red' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={cn('mt-1 text-lg font-semibold tabular-nums text-slate-900', tone === 'amber' && 'text-amber-700', tone === 'red' && 'text-red-700')}>
        {value}
      </p>
    </div>
  )
}

export function StockAvailablePage() {
  useDocumentTitle('Stok tersedia')
  const { can } = useAccess()
  const canCard = can('inventory.stockcard')

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<StockFilter>('all')
  const [warehouseId, setWarehouseId] = useState('')
  const [page, setPage] = useState(1)
  const debounced = useDebounced(search)

  const warehouses = useMasterList<Tables<'warehouses'>>('warehouses', 'name')
  const activeWarehouses = useMemo(() => (warehouses.data ?? []).filter((w) => w.is_active), [warehouses.data])

  const summary = useStockSummary(warehouseId)
  const list = useStockOverview({ warehouseId, search: debounced, filter, page })
  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const s = summary.data
  const filtering = debounced.trim() !== '' || filter !== 'all'

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/stok" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Stok
      </Link>
      <PageHeader title="Stok tersedia" description="Jumlah barang saat ini per produk." />

      {s && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Jenis barang" value={formatNumber(s.productCount)} />
          <Stat label="Menipis" value={formatNumber(s.lowStock)} tone={s.lowStock > 0 ? 'amber' : undefined} />
          <Stat label="Habis" value={formatNumber(s.outOfStock)} tone={s.outOfStock > 0 ? 'red' : undefined} />
          {s.totalValue !== null && <Stat label="Nilai persediaan" value={formatRupiah(s.totalValue)} />}
        </div>
      )}

      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchBox
          value={search}
          onChange={(v) => {
            setSearch(v)
            setPage(1)
          }}
          placeholder="Cari nama, SKU, barcode"
        />
        <Select
          aria-label="Gudang"
          value={warehouseId}
          onChange={(e) => {
            setWarehouseId(e.target.value)
            setPage(1)
          }}
          className="sm:max-w-48"
        >
          <option value="">Semua gudang</option>
          {activeWarehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </Select>
      </div>

      <div role="tablist" aria-label="Filter stok" className="mb-3 flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            role="tab"
            aria-selected={filter === f.key}
            onClick={() => {
              setFilter(f.key)
              setPage(1)
            }}
            className={cn(
              'shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium',
              filter === f.key ? 'border-brand-500 bg-brand-500 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <Card className="overflow-hidden">
        {list.isPending ? (
          <LoadingBlock />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : rows.length === 0 ? (
          filtering ? (
            <EmptyState icon={Search} title="Tidak ada barang yang cocok" description="Ubah kata kunci atau filter." />
          ) : (
            <EmptyState
              icon={Boxes}
              title="Belum ada produk"
              description="Tambahkan produk lebih dulu, lalu catat saldo awal atau stok masuk."
            />
          )
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => {
              const level = stockLevel(r.qty, r.minStock)
              const body = (
                <div className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{r.name}</p>
                    <p className="truncate text-xs text-slate-500">
                      {r.sku}
                      {r.avgCost !== null ? ` · HPP ${formatRupiah(r.avgCost)}` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold tabular-nums text-slate-900">
                      {formatNumber(r.qty)} <span className="font-normal text-slate-500">{r.unitCode}</span>
                    </p>
                    {r.totalValue !== null && <p className="text-xs text-slate-500 tabular-nums">{formatRupiah(r.totalValue)}</p>}
                  </div>
                  {level !== 'ok' && <Badge tone={LEVEL_TONE[level]}>{STOCK_LEVEL_LABEL[level]}</Badge>}
                </div>
              )
              return (
                <li key={r.productId}>
                  {canCard ? (
                    <Link to={`/stok/kartu/${r.productId}`} className="block hover:bg-slate-50">
                      {body}
                    </Link>
                  ) : (
                    body
                  )}
                </li>
              )
            })}
          </ul>
        )}
        <Pagination page={page} pageCount={totalPages(total)} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} />
      </Card>

      {(can('inventory.receive') || can('inventory.adjust')) && (
        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          {can('inventory.receive') && (
            <Link to="/stok/masuk" className="inline-flex items-center gap-1 text-brand-600 hover:underline">
              <PackagePlus className="size-4" aria-hidden /> Stok masuk
            </Link>
          )}
          {can('inventory.adjust') && (
            <Link to="/stok/keluar" className="inline-flex items-center gap-1 text-brand-600 hover:underline">
              <PackageMinus className="size-4" aria-hidden /> Stok keluar
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
