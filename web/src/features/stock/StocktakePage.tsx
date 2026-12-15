import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCheck, Save } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import { cn } from '@/lib/cn'
import { toUserMessage } from '@/lib/errors'
import { formatDateTime, formatNumber } from '@/lib/format'
import { sanitizeSearch } from '@/lib/parse'
import { useDocumentTitle } from '@/lib/hooks'
import { Button } from '@/components/ui/button'
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader } from '@/components/ui/card'
import { Checkbox, Input } from '@/components/ui/form'
import { ConfirmDialog } from '@/components/ui/modal'
import { Pagination } from '@/components/ui/table'
import { useToast } from '@/components/ui/toast-context'
import { totalPages } from '@/lib/db'
import { SearchBox } from '@/features/master/shared'
import {
  useCancelStocktake,
  usePostStocktake,
  useSaveCounts,
  useStocktake,
  type CountInput,
  type StocktakeLine,
} from '@/features/stock/queries'
import { STOCKTAKE_STATUS, countDiff, formatSignedQty, parseQty, toNullableCount } from '@/features/stock/stock-utils'
import { toInputNumber } from '@/lib/format'

const LINES_PER_PAGE = 40

function serverValue(l: StocktakeLine): string {
  return l.countedQty === null ? '' : toInputNumber(l.countedQty)
}

export function StocktakePage() {
  const { id = '' } = useParams()
  const toast = useToast()
  const { can } = useAccess()
  const q = useStocktake(id)
  const save = useSaveCounts(id)
  const post = usePostStocktake(id)
  const cancel = useCancelStocktake(id)
  useDocumentTitle(q.data ? q.data.docNumber : 'Stock opname')

  // Hanya baris yang diubah pengguna disimpan di sini; selebihnya dibaca dari server.
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [search, setSearch] = useState('')
  const [onlyUncounted, setOnlyUncounted] = useState(false)
  const [page, setPage] = useState(1)
  const [confirmPost, setConfirmPost] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const data = q.data
  const draft = data?.status === 'draft'
  const canCount = can('stocktake.count') && draft
  const canPost = can('stocktake.post') && draft
  const canCancel = can('stocktake.create') && draft

  const valueOf = (l: StocktakeLine) => edits[l.productId] ?? serverValue(l)

  const stats = useMemo(() => {
    if (!data) return { counted: 0, total: 0, diffs: 0 }
    let counted = 0
    let diffs = 0
    for (const l of data.lines) {
      const v = edits[l.productId] ?? serverValue(l)
      if (v.trim() !== '') counted += 1
      const d = countDiff(v, l.systemQty)
      if (d !== null && d !== 0) diffs += 1
    }
    return { counted, total: data.lines.length, diffs }
  }, [data, edits])

  const filtered = useMemo(() => {
    if (!data) return []
    const term = sanitizeSearch(search).toLowerCase()
    return data.lines.filter((l) => {
      if (term !== '' && !l.name.toLowerCase().includes(term) && !l.sku.toLowerCase().includes(term)) return false
      if (onlyUncounted && (edits[l.productId] ?? serverValue(l)).trim() !== '') return false
      return true
    })
  }, [data, search, onlyUncounted, edits])

  const pageRows = filtered.slice((page - 1) * LINES_PER_PAGE, page * LINES_PER_PAGE)

  /** Baris yang berubah dibanding server, atau galat bila ada angka tidak valid. */
  function collect(): { counts: CountInput[]; invalid: string | null } {
    const counts: CountInput[] = []
    if (!data) return { counts, invalid: null }
    for (const l of data.lines) {
      const edited = edits[l.productId]
      if (edited === undefined || edited === serverValue(l)) continue
      const parsed = toNullableCount(edited)
      if (parsed === 'invalid') return { counts, invalid: `Jumlah hitung "${l.name}" tidak valid.` }
      counts.push({ productId: l.productId, countedQty: parsed, note: l.note ?? '' })
    }
    return { counts, invalid: null }
  }

  const pending = collect()
  const dirtyCount = pending.counts.length

  async function saveCounts(): Promise<boolean> {
    setError(null)
    const { counts, invalid } = collect()
    if (invalid) {
      setError(invalid)
      return false
    }
    if (counts.length === 0) return true
    try {
      await save.mutateAsync(counts)
      setEdits({})
      return true
    } catch (e) {
      setError(toUserMessage(e))
      return false
    }
  }

  async function handleSave() {
    if (await saveCounts()) toast.success('Hitungan tersimpan')
  }

  async function handlePost() {
    if (!(await saveCounts())) {
      setConfirmPost(false)
      return
    }
    try {
      const r = await post.mutateAsync('')
      toast.success('Opname diposting', r.adjusted ? `${r.adjusted} barang disesuaikan (${r.docNumber}).` : 'Tidak ada selisih.')
      setConfirmPost(false)
    } catch (e) {
      setError(toUserMessage(e))
      setConfirmPost(false)
    }
  }

  async function handleCancel() {
    try {
      await cancel.mutateAsync()
      toast.success('Sesi opname dibatalkan')
    } catch (e) {
      setError(toUserMessage(e))
    } finally {
      setConfirmCancel(false)
    }
  }

  if (q.isPending) return <LoadingBlock />
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />
  if (!data) return <EmptyState title="Sesi opname tidak ditemukan" description="Sesi tidak ada atau Anda tidak berwenang melihatnya." />

  const st = STOCKTAKE_STATUS[data.status] ?? { label: data.status, tone: 'slate' as const }

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/stok/opname" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Stock opname
      </Link>
      <PageHeader
        title={data.docNumber}
        description={`${data.warehouseName} · dibuat ${formatDateTime(data.createdAt)}`}
        actions={<Badge tone={st.tone}>{st.label}</Badge>}
      />

      {data.notes && <p className="mb-3 text-sm text-slate-600">{data.notes}</p>}

      <div className="mb-3 grid grid-cols-3 gap-3 text-center">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Dihitung</p>
          <p className="text-lg font-semibold tabular-nums">
            {stats.counted}/{stats.total}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Ada selisih</p>
          <p className={cn('text-lg font-semibold tabular-nums', stats.diffs > 0 && 'text-amber-700')}>{stats.diffs}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Belum dihitung</p>
          <p className="text-lg font-semibold tabular-nums">{stats.total - stats.counted}</p>
        </div>
      </div>

      {draft && (
        <Notice tone="info" className="mb-3">
          Isi jumlah fisik dalam <strong>satuan dasar</strong>. Barang yang dikosongkan tidak diubah. Saat diposting, stok
          disesuaikan dengan stok sistem <em>saat itu</em>, jadi transaksi yang terjadi selama menghitung tetap benar.
        </Notice>
      )}
      {error && <Notice tone="error" className="mb-3">{error}</Notice>}
      {data.status === 'posted' && data.documentId && (
        <Notice tone="success" className="mb-3">
          Opname sudah diposting.{' '}
          <Link to={`/stok/dokumen/${data.documentId}`} className="font-medium underline">
            Lihat dokumen penyesuaian
          </Link>
        </Notice>
      )}
      {data.status === 'posted' && !data.documentId && (
        <Notice tone="success" className="mb-3">Opname diposting tanpa selisih, tidak ada penyesuaian stok.</Notice>
      )}

      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchBox
          value={search}
          onChange={(v) => {
            setSearch(v)
            setPage(1)
          }}
          placeholder="Cari nama atau SKU"
        />
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <Checkbox
            checked={onlyUncounted}
            onChange={(e) => {
              setOnlyUncounted(e.target.checked)
              setPage(1)
            }}
          />
          Belum dihitung saja
        </label>
      </div>

      <Card className="overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState title="Tidak ada barang" description="Ubah kata kunci atau filter." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {pageRows.map((l) => {
              const v = valueOf(l)
              const diff = draft ? countDiff(v, l.systemQty) : l.diffQty
              const invalid = draft && v.trim() !== '' && (parseQty(v) === null || (parseQty(v) ?? 0) < 0)
              return (
                <li key={l.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{l.name}</p>
                    <p className="text-xs text-slate-500">
                      {l.sku} · Sistem {formatNumber(data.status === 'posted' ? (l.balanceAtPost ?? l.systemQty) : l.systemQty)} {l.unitCode}
                    </p>
                  </div>
                  {diff !== null && diff !== 0 && (
                    <span className={cn('text-xs font-semibold tabular-nums', diff > 0 ? 'text-emerald-700' : 'text-red-700')}>
                      {formatSignedQty(diff, formatNumber)}
                    </span>
                  )}
                  {canCount ? (
                    <Input
                      aria-label={`Jumlah fisik ${l.name}`}
                      inputMode="decimal"
                      placeholder="—"
                      value={v}
                      invalid={invalid}
                      onChange={(e) => setEdits((prev) => ({ ...prev, [l.productId]: e.target.value }))}
                      className="w-24 text-right tabular-nums"
                    />
                  ) : (
                    <span className="w-24 text-right text-sm tabular-nums text-slate-800">
                      {l.countedQty === null ? '—' : `${formatNumber(l.countedQty)} ${l.unitCode}`}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        <Pagination page={page} pageCount={totalPages(filtered.length, LINES_PER_PAGE)} total={filtered.length} pageSize={LINES_PER_PAGE} onPageChange={setPage} />
      </Card>

      {draft && (
        <div className="sticky bottom-20 z-10 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-md backdrop-blur lg:bottom-4">
          <div>
            {canCancel && (
              <Button variant="ghost" onClick={() => setConfirmCancel(true)} disabled={save.isPending || post.isPending}>
                Batalkan sesi
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            {canCount && (
              <Button variant="secondary" onClick={() => void handleSave()} loading={save.isPending} disabled={dirtyCount === 0 || post.isPending}>
                <Save className="size-4" aria-hidden /> Simpan{dirtyCount > 0 ? ` (${dirtyCount})` : ''}
              </Button>
            )}
            {canPost && (
              <Button onClick={() => setConfirmPost(true)} disabled={stats.counted === 0 || save.isPending}>
                <CheckCheck className="size-4" aria-hidden /> Posting
              </Button>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmPost}
        onClose={() => setConfirmPost(false)}
        onConfirm={() => void handlePost()}
        title="Posting hasil opname?"
        tone="primary"
        confirmLabel="Ya, posting"
        busy={post.isPending || save.isPending}
        description={
          <>
            Stok disesuaikan menjadi hasil hitung untuk <strong>{stats.counted}</strong> barang ({stats.diffs} berselisih).
            Barang yang belum dihitung tidak diubah. Posting tidak dapat dibatalkan; koreksi berikutnya lewat penyesuaian.
          </>
        }
      />
      <ConfirmDialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={() => void handleCancel()}
        title="Batalkan sesi opname?"
        confirmLabel="Ya, batalkan"
        busy={cancel.isPending}
        description="Hasil hitungan sesi ini dibuang dan stok tidak diubah."
      />
    </div>
  )
}
