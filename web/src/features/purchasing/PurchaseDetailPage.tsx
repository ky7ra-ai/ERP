import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Ban, HandCoins, Undo2 } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import { toUserMessage } from '@/lib/errors'
import { formatDateOnly, formatDateTime, formatNumber, formatRupiah, toInputNumber } from '@/lib/format'
import { parseDecimalId } from '@/lib/parse'
import { useDocumentTitle } from '@/lib/hooks'
import { Button, IconButton } from '@/components/ui/button'
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader } from '@/components/ui/card'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { ConfirmDialog, Modal } from '@/components/ui/modal'
import { useToast } from '@/components/ui/toast-context'
import { newIdempotencyKey } from '@/features/stock/stock-utils'
import { todayJakarta, usePurchase, useRecordPayment, useVoidPayment, type PurchaseDetail } from '@/features/purchasing/queries'
import {
  PAYMENT_TYPE_LABEL,
  PAY_METHODS,
  PAY_METHOD_LABEL,
  dueInfo,
  remainingReturnable,
  round2,
  type PayMethod,
  type PaymentType,
} from '@/features/purchasing/purchase-utils'

function PaymentForm({ purchase, onClose }: { purchase: PurchaseDetail; onClose: () => void }) {
  const toast = useToast()
  const record = useRecordPayment()
  const today = todayJakarta()
  const [amount, setAmount] = useState(toInputNumber(purchase.balanceDue))
  const [method, setMethod] = useState<PayMethod>('cash')
  const [date, setDate] = useState(today)
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [idemKey] = useState(newIdempotencyKey)

  const value = parseDecimalId(amount)
  const amountError =
    value === null ? 'Isi jumlah.' : value <= 0 ? 'Harus lebih dari 0.' : value > purchase.balanceDue ? 'Melebihi sisa utang.' : undefined

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (amountError || value === null) {
      setError(amountError ?? 'Isi jumlah.')
      return
    }
    if (date < purchase.purchaseDate) {
      setError('Tanggal bayar sebelum tanggal pembelian.')
      return
    }
    try {
      await record.mutateAsync({ purchaseId: purchase.id, amount: value, method, paidDate: date, reference, notes, idempotencyKey: idemKey })
      toast.success('Pembayaran tercatat', formatRupiah(value))
      onClose()
    } catch (err) {
      setError(toUserMessage(err))
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
      <p className="text-sm text-slate-600">
        Sisa utang <span className="font-semibold tabular-nums text-slate-900">{formatRupiah(purchase.balanceDue)}</span>
      </p>
      <Field label="Jumlah dibayar (Rp)" htmlFor="pay-amount" required error={error && amountError ? amountError : undefined}>
        <Input id="pay-amount" inputMode="decimal" value={amount} invalid={Boolean(error && amountError)} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Metode" htmlFor="pay-method" required>
          <Select id="pay-method" value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
            {PAY_METHODS.map((m) => (
              <option key={m} value={m}>
                {PAY_METHOD_LABEL[m]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Tanggal" htmlFor="pay-date" required>
          <Input id="pay-date" type="date" value={date} max={today} min={purchase.purchaseDate} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <Field label="Referensi" htmlFor="pay-ref" hint="Opsional, mis. no. transfer.">
        <Input id="pay-ref" value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)} />
      </Field>
      <Field label="Catatan" htmlFor="pay-notes">
        <Textarea id="pay-notes" rows={2} value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {error && !(amountError && error === amountError) && <Notice tone="error">{error}</Notice>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={record.isPending}>
          Batal
        </Button>
        <Button type="submit" loading={record.isPending}>
          Simpan pembayaran
        </Button>
      </div>
    </form>
  )
}

export function PurchaseDetailPage() {
  const { id } = useParams()
  const query = usePurchase(id)
  useDocumentTitle(query.data ? query.data.docNumber : 'Pembelian')
  const { can } = useAccess()
  const toast = useToast()
  const voidPayment = useVoidPayment()
  const [payOpen, setPayOpen] = useState(false)
  const [voidId, setVoidId] = useState<string | null>(null)
  const [voidError, setVoidError] = useState<string | null>(null)

  const p = query.data
  const returnable = useMemo(
    () => (p ? p.lines.some((l) => remainingReturnable(l.qtyBase, l.returnedQtyBase, l.factor) > 0) : false),
    [p],
  )

  if (query.isPending) return <LoadingBlock />
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  if (!p) return <EmptyState title="Pembelian tidak ditemukan" description="Faktur tidak ada atau Anda tidak berwenang melihatnya." />

  const info = dueInfo(p.balanceDue, p.dueDate, todayJakarta())
  const canPay = can('purchases.pay') && p.balanceDue > 0
  const canReturn = can('purchases.return') && returnable

  async function confirmVoid(reason: string) {
    if (!voidId) return
    setVoidError(null)
    try {
      await voidPayment.mutateAsync({ paymentId: voidId, reason })
      toast.success('Pembayaran dibatalkan')
      setVoidId(null)
    } catch (err) {
      setVoidError(toUserMessage(err))
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/pembelian" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Pembelian
      </Link>
      <PageHeader
        title={p.docNumber}
        description={`${p.supplierName} · ${p.warehouseName}`}
        actions={<Badge tone={info.tone}>{info.label}</Badge>}
      />

      {(canPay || canReturn) && (
        <div className="mb-4 flex flex-wrap gap-2">
          {canPay && (
            <Button onClick={() => setPayOpen(true)}>
              <HandCoins className="size-4" aria-hidden /> Bayar
            </Button>
          )}
          {canReturn && (
            <Link
              to={`/pembelian/${p.id}/retur`}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <Undo2 className="size-4" aria-hidden /> Retur
            </Link>
          )}
        </div>
      )}

      {p.balanceDue < 0 && (
        <Notice tone="info" className="mb-4">
          Faktur sudah dibayar lebih besar dari nilai setelah retur. Selisih {formatRupiah(-p.balanceDue)} adalah hak Anda dari supplier (pengembalian dana belum dicatat di aplikasi).
        </Notice>
      )}

      <Card className="mb-4 grid gap-3 p-4 text-sm sm:grid-cols-2">
        <Info label="Tanggal pembelian" value={formatDateOnly(p.purchaseDate)} />
        <Info label="Pembayaran" value={PAYMENT_TYPE_LABEL[p.paymentType as PaymentType] ?? p.paymentType} />
        {p.dueDate && <Info label="Jatuh tempo" value={formatDateOnly(p.dueDate)} />}
        {p.supplierInvoiceNo && <Info label="No. faktur supplier" value={p.supplierInvoiceNo} />}
        <Info label="Dicatat" value={formatDateTime(p.createdAt)} />
        {p.stockDocumentId && (
          <div>
            <p className="text-xs text-slate-500">Dokumen stok</p>
            {can('inventory.view') ? (
              <Link to={`/stok/dokumen/${p.stockDocumentId}`} className="font-medium text-brand-600 hover:underline">
                Lihat penerimaan barang
              </Link>
            ) : (
              <p className="font-medium">Tercatat</p>
            )}
          </div>
        )}
        {p.notes && (
          <div className="sm:col-span-2">
            <p className="text-xs text-slate-500">Catatan</p>
            <p>{p.notes}</p>
          </div>
        )}
      </Card>

      <Card className="mb-4 overflow-hidden">
        <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900">Barang</h2>
        <ul className="divide-y divide-slate-100">
          {p.lines.map((l) => {
            const left = remainingReturnable(l.qtyBase, l.returnedQtyBase, l.factor)
            const returned = round2(l.quantity - left)
            return (
              <li key={l.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">{l.name}</p>
                  <p className="text-xs text-slate-500">
                    {l.sku} · {formatNumber(l.quantity)} {l.unitCode} × {formatRupiah(l.unitPrice)}
                    {l.discountAmount > 0 ? ` − ${formatRupiah(l.discountAmount)}` : ''}
                  </p>
                  {returned > 0 && (
                    <p className="text-xs text-amber-700">
                      Diretur {formatNumber(returned)} {l.unitCode} ({formatRupiah(l.returnedValue)})
                    </p>
                  )}
                  {l.note && <p className="mt-1 text-xs text-slate-500">{l.note}</p>}
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold tabular-nums">{formatRupiah(l.lineTotal)}</p>
                  {l.landedTotal !== l.lineTotal && <p className="text-xs text-slate-400 tabular-nums">Masuk stok {formatRupiah(l.landedTotal)}</p>}
                </div>
              </li>
            )
          })}
        </ul>
      </Card>

      <Card className="mb-4 space-y-1.5 p-4 text-sm">
        <Sum label="Subtotal barang" value={formatRupiah(p.subtotal)} />
        {p.discountAmount > 0 && <Sum label="Diskon faktur" value={`−${formatRupiah(p.discountAmount)}`} />}
        {p.otherCost > 0 && <Sum label="Ongkir / biaya lain" value={formatRupiah(p.otherCost)} />}
        <Sum label="Total faktur" value={formatRupiah(p.total)} strong />
        {p.returnedAmount > 0 && <Sum label="Retur" value={`−${formatRupiah(p.returnedAmount)}`} />}
        <Sum label="Dibayar" value={`−${formatRupiah(p.paidAmount)}`} />
        <div className="border-t border-slate-100 pt-1.5">
          <Sum label={p.balanceDue < 0 ? 'Lebih bayar' : 'Sisa utang'} value={formatRupiah(Math.abs(p.balanceDue))} strong />
        </div>
      </Card>

      <Card className="mb-4 overflow-hidden">
        <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900">Pembayaran</h2>
        {p.payments.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-slate-500">Belum ada pembayaran.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {p.payments.map((x) => (
              <li key={x.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className={x.voidedAt ? 'text-sm font-medium text-slate-400 line-through' : 'text-sm font-medium text-slate-900'}>
                    {x.docNumber}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDateOnly(x.paidDate)} · {PAY_METHOD_LABEL[x.method as PayMethod] ?? x.method}
                    {x.reference ? ` · ${x.reference}` : ''}
                  </p>
                  {x.notes && <p className="text-xs text-slate-500">{x.notes}</p>}
                  {x.voidedAt && <p className="text-xs text-red-600">Dibatalkan: {x.voidReason}</p>}
                </div>
                <div className="flex shrink-0 items-start gap-1">
                  <p className={x.voidedAt ? 'text-sm tabular-nums text-slate-400 line-through' : 'text-sm font-semibold tabular-nums'}>
                    {formatRupiah(x.amount)}
                  </p>
                  {can('purchases.pay') && !x.voidedAt && (
                    <IconButton
                      label={`Batalkan pembayaran ${x.docNumber}`}
                      tone="danger"
                      className="-my-1.5"
                      onClick={() => {
                        setVoidError(null)
                        setVoidId(x.id)
                      }}
                    >
                      <Ban className="size-4" aria-hidden />
                    </IconButton>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {p.returns.length > 0 && (
        <Card className="mb-4 overflow-hidden">
          <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900">Retur</h2>
          <ul className="divide-y divide-slate-100">
            {p.returns.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{r.docNumber}</p>
                  <p className="text-xs text-slate-500">
                    {formatDateOnly(r.returnDate)} · {r.reason}
                  </p>
                  {r.stockDocumentId && can('inventory.view') && (
                    <Link to={`/stok/dokumen/${r.stockDocumentId}`} className="text-xs text-brand-600 hover:underline">
                      Lihat dokumen stok
                    </Link>
                  )}
                </div>
                <p className="shrink-0 text-sm font-semibold tabular-nums">{formatRupiah(r.totalAmount)}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="text-xs text-slate-500">
        Faktur pembelian tidak dapat diubah atau dihapus. Koreksi barang dilakukan lewat retur; salah catat pembayaran dilakukan dengan membatalkan pembayaran.
      </p>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Bayar utang supplier" description={p.docNumber}>
        <PaymentForm purchase={p} onClose={() => setPayOpen(false)} />
      </Modal>

      <ConfirmDialog
        open={voidId !== null}
        onClose={() => setVoidId(null)}
        onConfirm={(reason) => void confirmVoid(reason)}
        title="Batalkan pembayaran?"
        description={
          <>
            Sisa utang faktur akan bertambah kembali. Pembayaran tetap tercatat sebagai dibatalkan.
            {voidError && <span className="mt-2 block font-medium text-red-600">{voidError}</span>}
          </>
        }
        confirmLabel="Batalkan pembayaran"
        busy={voidPayment.isPending}
        reasonLabel="Alasan pembatalan"
        reasonRequired
      />
    </div>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-slate-500">{label}</p>
      <p className="font-medium">{value}</p>
    </div>
  )
}

function Sum({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={strong ? 'font-semibold text-slate-900' : 'text-slate-600'}>{label}</span>
      <span className={strong ? 'text-base font-semibold tabular-nums text-slate-900' : 'tabular-nums text-slate-800'}>{value}</span>
    </div>
  )
}
