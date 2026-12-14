import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, History } from 'lucide-react'
import { totalPages } from '@/lib/db'
import { useDocumentTitle } from '@/lib/hooks'
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/components/ui/card'
import { Field, Input, Select } from '@/components/ui/form'
import { Pagination } from '@/components/ui/table'
import { useMasterList } from '@/features/master/crud'
import { LedgerList } from '@/features/stock/LedgerList'
import { PAGE_SIZE, useLedger } from '@/features/stock/queries'
import { MOVEMENT_TYPES, movementLabel } from '@/features/stock/stock-utils'
import type { Tables } from '@/types/database'

/** Riwayat mutasi seluruh produk, dengan filter jenis, gudang, dan tanggal. */
export function MovementsPage() {
  useDocumentTitle('Riwayat mutasi stok')
  const [type, setType] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const warehouses = useMasterList<Tables<'warehouses'>>('warehouses', 'name')
  const ledger = useLedger({ productId: '', warehouseId, type, from, to, page })
  const rows = ledger.data?.rows ?? []
  const count = ledger.data?.count ?? 0

  function reset<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v)
      setPage(1)
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/stok" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Stok
      </Link>
      <PageHeader title="Riwayat mutasi" description="Semua pergerakan stok, terbaru di atas." />

      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Jenis" htmlFor="mv-type">
          <Select id="mv-type" value={type} onChange={(e) => reset(setType)(e.target.value)}>
            <option value="">Semua</option>
            {MOVEMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {movementLabel(t)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Gudang" htmlFor="mv-wh">
          <Select id="mv-wh" value={warehouseId} onChange={(e) => reset(setWarehouseId)(e.target.value)}>
            <option value="">Semua</option>
            {(warehouses.data ?? []).map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Dari" htmlFor="mv-from">
          <Input id="mv-from" type="date" value={from} max={to || undefined} onChange={(e) => reset(setFrom)(e.target.value)} />
        </Field>
        <Field label="Sampai" htmlFor="mv-to">
          <Input id="mv-to" type="date" value={to} min={from || undefined} onChange={(e) => reset(setTo)(e.target.value)} />
        </Field>
      </div>

      <Card className="overflow-hidden">
        {ledger.isPending ? (
          <LoadingBlock />
        ) : ledger.isError ? (
          <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={History} title="Tidak ada mutasi" description="Belum ada mutasi yang cocok dengan filter." />
        ) : (
          <LedgerList rows={rows} showProduct />
        )}
        <Pagination page={page} pageCount={totalPages(count)} total={count} pageSize={PAGE_SIZE} onPageChange={setPage} />
      </Card>
    </div>
  )
}
