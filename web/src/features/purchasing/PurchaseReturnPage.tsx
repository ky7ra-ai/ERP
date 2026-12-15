import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Undo2 } from 'lucide-react'
import { toUserMessage } from '@/lib/errors'
import { formatNumber, formatRupiah, toInputNumber } from '@/lib/format'
import { parseDecimalId } from '@/lib/parse'
import { useDocumentTitle } from '@/lib/hooks'
import { cn } from '@/lib/cn'
import { Button } from '@/components/ui/button'
import { Card, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader } from '@/components/ui/card'
import { Field, Input, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { newIdempotencyKey } from '@/features/stock/stock-utils'
import { todayJakarta, usePostReturn, usePurchase } from '@/features/purchasing/queries'
import {
  buildReturnLines,
  estimateReturnValue,
  remainingReturnable,
  round2,
  validateReturn,
  type ReturnDraft,
} from '@/features/purchasing/purchase-utils'

export function PurchaseReturnPage() {
  const { id } = useParams()
  const query = usePurchase(id)
  useDocumentTitle('Retur pembelian')
  const navigate = useNavigate()
  const toast = useToast()
  const post = usePostReturn()
  const today = todayJakarta()

  const [qty, setQty] = useState<Record<string, string>>({})
  const [lineNotes, setLineNotes] = useState<Record<string, string>>({})
  const [returnDate, setReturnDate] = useState(today)
  const [reason, setReason] = useState('')
  const [notes, setNotes] = useState('')
  const [showErrors, setShowErrors] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const p = query.data
  const rows = useMemo(
    () =>
      (p?.lines ?? []).map((l) => ({
        line: l,
        remaining: remainingReturnable(l.qtyBase, l.returnedQtyBase, l.factor),
      })),
    [p],
  )

  const drafts: ReturnDraft[] = rows.map((r) => ({ lineId: r.line.id, quantity: qty[r.line.id] ?? '', note: lineNotes[r.line.id] ?? '' }))
  const validation = validateReturn(
    drafts,
    rows.map((r) => ({ id: r.line.id, remaining: r.remaining })),
    reason,
  )
  const estimate = round2(
    rows.reduce((sum, r) => {
      const q = parseDecimalId(qty[r.line.id] ?? '')
      if (q === null || q <= 0 || q > r.remaining + 1e-9) return sum
      return sum + estimateReturnValue(q, r.remaining, r.line.landedTotal, r.line.returnedValue, r.line.quantity)
    }, 0),
  )

  // Kunci idempotensi tetap selama isi formulir sama, berganti bila isi berubah.
  const signature = JSON.stringify({ id, drafts, returnDate, reason, notes })
  const idemKey = useMemo(() => newIdempotencyKey(), [signature]) // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setShowErrors(true)
    setSubmitError(null)
    if (!validation.ok || !p) return
    if (returnDate < p.purchaseDate) {
      setSubmitError('Tanggal retur sebelum tanggal pembelian.')
      return
    }
    try {
      const result = await post.mutateAsync({
        purchaseId: p.id,
        lines: buildReturnLines(drafts),
        returnDate,
        reason,
        notes,
        idempotencyKey: idemKey,
      })
      toast.success('Retur tersimpan', result.docNumber ?? undefined)
      navigate(`/pembelian/${p.id}`, { replace: true })
    } catch (err) {
      setSubmitError(toUserMessage(err))
    }
  }

  if (query.isPending) return <LoadingBlock />
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  if (!p) return <EmptyState title="Pembelian tidak ditemukan" description="Faktur tidak ada atau Anda tidak berwenang melihatnya." />

  const anyLeft = rows.some((r) => r.remaining > 0)

  return (
    <div className="mx-auto max-w-3xl">
      <Link to={`/pembelian/${p.id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> {p.docNumber}
      </Link>
      <PageHeader
        title="Retur pembelian"
        description={`${p.supplierName} · stok berkurang sebesar nilai pembelian asli. Retur hanya bisa bila stok masih ada.`}
      />

      {!anyLeft ? (
        <EmptyState title="Tidak ada barang yang bisa diretur" description="Semua barang pada faktur ini sudah diretur." />
      ) : (
        <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
          <Card className="overflow-hidden">
            <ul className="divide-y divide-slate-100">
              {rows.map(({ line: l, remaining }) => {
                const err = showErrors ? validation.errors[l.id] : undefined
                return (
                  <li key={l.id} className={cn('px-4 py-3', err && 'bg-red-50/40')}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">{l.name}</p>
                        <p className="text-xs text-slate-500">
                          {l.sku} · dibeli {formatNumber(l.quantity)} {l.unitCode} · bisa diretur{' '}
                          <span className="font-medium text-slate-700">
                            {formatNumber(remaining)} {l.unitCode}
                          </span>
                        </p>
                      </div>
                      {remaining > 0 && (
                        <Button variant="ghost" size="sm" onClick={() => setQty((q) => ({ ...q, [l.id]: toInputNumber(remaining) }))}>
                          Semua
                        </Button>
                      )}
                    </div>
                    {remaining > 0 ? (
                      <div className="mt-2 grid grid-cols-2 gap-3">
                        <Field label={`Jumlah retur (${l.unitCode})`} htmlFor={`rq-${l.id}`} error={err}>
                          <Input
                            id={`rq-${l.id}`}
                            inputMode="decimal"
                            placeholder="0"
                            value={qty[l.id] ?? ''}
                            invalid={Boolean(err)}
                            onChange={(e) => {
                              setSubmitError(null)
                              setQty((q) => ({ ...q, [l.id]: e.target.value }))
                            }}
                          />
                        </Field>
                        <Field label="Catatan" htmlFor={`rn-${l.id}`}>
                          <Input id={`rn-${l.id}`} maxLength={200} value={lineNotes[l.id] ?? ''} onChange={(e) => setLineNotes((n) => ({ ...n, [l.id]: e.target.value }))} />
                        </Field>
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-slate-400">Sudah diretur semua.</p>
                    )}
                  </li>
                )
              })}
            </ul>
          </Card>

          <Card className="space-y-4 p-4 sm:p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Tanggal retur" htmlFor="rt-date" required>
                <Input id="rt-date" type="date" value={returnDate} min={p.purchaseDate} max={today} onChange={(e) => setReturnDate(e.target.value)} />
              </Field>
              <Field label="Alasan" htmlFor="rt-reason" required error={showErrors && reason.trim() === '' ? 'Alasan wajib diisi.' : undefined}>
                <Input
                  id="rt-reason"
                  list="rt-reason-hints"
                  value={reason}
                  maxLength={200}
                  invalid={showErrors && reason.trim() === ''}
                  onChange={(e) => setReason(e.target.value)}
                />
                <datalist id="rt-reason-hints">
                  {['Barang rusak', 'Salah kirim', 'Tidak sesuai pesanan', 'Kedaluwarsa'].map((h) => (
                    <option key={h} value={h} />
                  ))}
                </datalist>
              </Field>
            </div>
            <Field label="Catatan dokumen" htmlFor="rt-notes">
              <Textarea id="rt-notes" rows={2} value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </Card>

          {showErrors && validation.message && <Notice tone="error">{validation.message}</Notice>}
          {submitError && <Notice tone="error">{submitError}</Notice>}

          <div className="sticky bottom-20 z-10 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-md backdrop-blur lg:bottom-4">
            <p className="text-sm text-slate-600">
              Perkiraan nilai retur <span className="font-semibold tabular-nums text-slate-900">{formatRupiah(estimate)}</span>
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => navigate(`/pembelian/${p.id}`)} disabled={post.isPending}>
                Batal
              </Button>
              <Button type="submit" loading={post.isPending}>
                <Undo2 className="size-4" aria-hidden /> Simpan retur
              </Button>
            </div>
          </div>
        </form>
      )}
    </div>
  )
}
