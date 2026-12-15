import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ClipboardCheck, Plus } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import { toUserMessage } from '@/lib/errors'
import { totalPages } from '@/lib/db'
import { formatDate } from '@/lib/format'
import { useDocumentTitle } from '@/lib/hooks'
import { Button } from '@/components/ui/button'
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader } from '@/components/ui/card'
import { Field, Select, Textarea } from '@/components/ui/form'
import { Modal } from '@/components/ui/modal'
import { Pagination } from '@/components/ui/table'
import { useToast } from '@/components/ui/toast-context'
import { useMasterList } from '@/features/master/crud'
import { sortedWithPaths } from '@/features/master/categories-tree'
import { PAGE_SIZE, useCreateStocktake, useStocktakeList } from '@/features/stock/queries'
import { STOCKTAKE_STATUS } from '@/features/stock/stock-utils'
import type { Tables } from '@/types/database'

function NewStocktakeForm({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const toast = useToast()
  const create = useCreateStocktake()
  const warehouses = useMasterList<Tables<'warehouses'>>('warehouses', 'name')
  const categories = useMasterList<Tables<'categories'>>('categories', 'name')
  const active = useMemo(() => (warehouses.data ?? []).filter((w) => w.is_active), [warehouses.data])
  const catOptions = useMemo(() => (categories.data ? sortedWithPaths(categories.data) : []), [categories.data])
  const [warehouse, setWarehouse] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const warehouseId = warehouse !== '' ? warehouse : (active.find((w) => w.is_default) ?? active[0])?.id ?? ''

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    try {
      const id = await create.mutateAsync({ warehouseId, categoryId, notes })
      toast.success('Sesi opname dibuat')
      onClose()
      navigate(`/stok/opname/${id}`)
    } catch (err) {
      setError(toUserMessage(err))
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <p className="text-sm text-slate-600">
        Semua produk aktif akan masuk daftar hitung. Pilih kategori bila hanya sebagian barang yang dihitung.
      </p>
      <Field label="Gudang" htmlFor="st-wh" required>
        <Select id="st-wh" value={warehouseId} onChange={(e) => setWarehouse(e.target.value)}>
          {active.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Kategori" htmlFor="st-cat" hint="Kosong = semua kategori">
        <Select id="st-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Semua kategori</option>
          {catOptions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.path}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Catatan" htmlFor="st-notes">
        <Textarea id="st-notes" rows={2} value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
          Batal
        </Button>
        <Button type="submit" loading={create.isPending} disabled={warehouseId === ''}>
          Mulai opname
        </Button>
      </div>
    </form>
  )
}

export function StocktakeListPage() {
  useDocumentTitle('Stock opname')
  const { can } = useAccess()
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState(false)
  const list = useStocktakeList(page)
  const rows = list.data?.rows ?? []
  const count = list.data?.count ?? 0

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/stok" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Stok
      </Link>
      <PageHeader
        title="Stock opname"
        description="Hitung fisik barang, lalu sesuaikan stok sistem dengan hasil hitung."
        actions={
          can('stocktake.create') && (
            <Button onClick={() => setOpen(true)}>
              <Plus className="size-4" aria-hidden /> Opname baru
            </Button>
          )
        }
      />
      <Card className="overflow-hidden">
        {list.isPending ? (
          <LoadingBlock />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={ClipboardCheck} title="Belum ada sesi opname" description="Mulai sesi opname untuk menghitung stok fisik." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => {
              const st = STOCKTAKE_STATUS[r.status] ?? { label: r.status, tone: 'slate' as const }
              return (
                <li key={r.id}>
                  <Link to={`/stok/opname/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">{r.docNumber}</p>
                      <p className="truncate text-xs text-slate-500">
                        {r.warehouseName} · {formatDate(r.createdAt)}
                        {r.notes ? ` · ${r.notes}` : ''}
                      </p>
                    </div>
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
        <Pagination page={page} pageCount={totalPages(count)} total={count} pageSize={PAGE_SIZE} onPageChange={setPage} />
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Opname baru">
        <NewStocktakeForm onClose={() => setOpen(false)} />
      </Modal>
    </div>
  )
}
