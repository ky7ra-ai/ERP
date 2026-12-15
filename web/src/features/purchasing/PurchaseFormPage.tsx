import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { toUserMessage } from '@/lib/errors'
import { useDocumentTitle } from '@/lib/hooks'
import { cn } from '@/lib/cn'
import { formatRupiah, toInputNumber } from '@/lib/format'
import { parseDecimalId } from '@/lib/parse'
import { Button, IconButton } from '@/components/ui/button'
import { Card, LoadingBlock, Notice, PageHeader } from '@/components/ui/card'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { useMasterList } from '@/features/master/crud'
import { ProductPicker } from '@/features/stock/ProductPicker'
import { newIdempotencyKey } from '@/features/stock/stock-utils'
import type { ProductPick } from '@/features/stock/queries'
import { todayJakarta, usePostPurchase } from '@/features/purchasing/queries'
import {
  PAY_METHODS,
  PAY_METHOD_LABEL,
  buildPurchaseLines,
  computeTotals,
  round2,
  validatePurchase,
  type PayMethod,
  type PaymentType,
  type PurchaseForm,
  type PurchaseLineDraft,
} from '@/features/purchasing/purchase-utils'
import type { Tables } from '@/types/database'

type Line = PurchaseLineDraft & { units: ProductPick['units']; baseUnitCode: string }

export function PurchaseFormPage() {
  useDocumentTitle('Pembelian baru')
  const navigate = useNavigate()
  const toast = useToast()
  const post = usePostPurchase()
  const today = todayJakarta()

  const suppliers = useMasterList<Tables<'suppliers'>>('suppliers', 'name')
  const warehouses = useMasterList<Tables<'warehouses'>>('warehouses', 'name')
  const activeSuppliers = useMemo(() => (suppliers.data ?? []).filter((s) => s.is_active), [suppliers.data])
  const activeWarehouses = useMemo(() => (warehouses.data ?? []).filter((w) => w.is_active), [warehouses.data])

  const [supplierId, setSupplierId] = useState('')
  const [warehouseChoice, setWarehouseChoice] = useState('')
  const warehouseId =
    warehouseChoice !== '' ? warehouseChoice : (activeWarehouses.find((w) => w.is_default) ?? activeWarehouses[0])?.id ?? ''
  const [purchaseDate, setPurchaseDate] = useState(today)
  const [paymentType, setPaymentType] = useState<PaymentType>('cash')
  const [dueDate, setDueDate] = useState('')
  const [invoiceNo, setInvoiceNo] = useState('')
  const [headerDiscount, setHeaderDiscount] = useState('')
  const [otherCost, setOtherCost] = useState('')
  const [paidAmount, setPaidAmount] = useState('')
  const [payMethod, setPayMethod] = useState<PayMethod | ''>('cash')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [showErrors, setShowErrors] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const form: PurchaseForm = {
    supplierId,
    warehouseId,
    purchaseDate,
    paymentType,
    dueDate,
    supplierInvoiceNo: invoiceNo,
    headerDiscount,
    otherCost,
    paidAmount,
    payMethod,
    notes,
    lines,
  }
  const validation = validatePurchase(form, today)
  const hd = parseDecimalId(headerDiscount.trim() === '' ? '0' : headerDiscount) ?? 0
  const oc = parseDecimalId(otherCost.trim() === '' ? '0' : otherCost) ?? 0
  const totals = computeTotals(lines, hd, oc)
  const paidNow = paymentType === 'cash' ? totals.total : (parseDecimalId(paidAmount.trim() === '' ? '0' : paidAmount) ?? 0)
  const balance = round2(totals.total - paidNow)
  const supplier = activeSuppliers.find((s) => s.id === supplierId)
  const needMethod = paymentType === 'cash' ? totals.total > 0 : paidNow > 0

  // Kunci idempotensi tetap selama isi formulir sama (coba ulang aman), berganti bila isi berubah.
  const signature = JSON.stringify(form)
  const idemKey = useMemo(() => newIdempotencyKey(), [signature]) // eslint-disable-line react-hooks/exhaustive-deps

  function addProduct(p: ProductPick) {
    setSubmitError(null)
    const existing = lines.find((l) => l.productId === p.id && l.unitId === p.baseUnitId)
    if (existing) {
      setLines((ls) =>
        ls.map((l) => (l.key === existing.key ? { ...l, quantity: toInputNumber((parseDecimalId(l.quantity) ?? 0) + 1) } : l)),
      )
      return
    }
    setLines((ls) => [
      ...ls,
      {
        key: newIdempotencyKey(),
        productId: p.id,
        productLabel: `${p.name} · ${p.sku}`,
        baseUnitId: p.baseUnitId,
        unitId: p.baseUnitId,
        quantity: '1',
        unitPrice: '',
        discount: '',
        note: '',
        units: p.units,
        baseUnitCode: p.baseUnitCode,
      },
    ])
  }

  function patch(key: string, change: Partial<Line>) {
    setSubmitError(null)
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...change } : l)))
  }

  function changeType(t: PaymentType) {
    setPaymentType(t)
    setSubmitError(null)
    if (t === 'credit' && paidAmount.trim() === '') setPayMethod('')
    if (t === 'cash' && payMethod === '') setPayMethod('cash')
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setShowErrors(true)
    setSubmitError(null)
    if (!validation.ok) return
    try {
      const result = await post.mutateAsync({
        supplierId,
        warehouseId,
        lines: buildPurchaseLines(lines),
        purchaseDate,
        paymentType,
        dueDate,
        supplierInvoiceNo: invoiceNo,
        discount: hd,
        otherCost: oc,
        paidAmount: paidNow,
        payMethod,
        notes,
        idempotencyKey: idemKey,
      })
      toast.success('Pembelian tersimpan', result.docNumber ?? undefined)
      navigate(result.purchaseId ? `/pembelian/${result.purchaseId}` : '/pembelian', { replace: true })
    } catch (err) {
      setSubmitError(toUserMessage(err))
    }
  }

  if (suppliers.isPending || warehouses.isPending) return <LoadingBlock />
  const noSupplier = activeSuppliers.length === 0
  const noWarehouse = activeWarehouses.length === 0
  const f = validation.fields
  const err = (v: string | undefined) => (showErrors ? v : undefined)

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/pembelian" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Pembelian
      </Link>
      <PageHeader title="Pembelian baru" description="Faktur disimpan = barang diterima di gudang. HPP dihitung dari harga beli, diskon, dan biaya lain." />

      {noSupplier && (
        <Notice tone="warning" className="mb-4">
          Belum ada supplier aktif. Tambahkan dulu di Lainnya → Supplier.
        </Notice>
      )}
      {noWarehouse && (
        <Notice tone="warning" className="mb-4">
          Belum ada gudang aktif. Tambahkan gudang di menu Stok → Gudang.
        </Notice>
      )}

      <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
        <Card className="space-y-4 p-4 sm:p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Supplier" htmlFor="pu-sup" required error={err(f.supplier)}>
              <Select id="pu-sup" value={supplierId} invalid={Boolean(err(f.supplier))} onChange={(e) => setSupplierId(e.target.value)} disabled={noSupplier}>
                <option value="">Pilih supplier…</option>
                {activeSuppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Gudang tujuan" htmlFor="pu-wh" required error={err(f.warehouse)}>
              <Select id="pu-wh" value={warehouseId} onChange={(e) => setWarehouseChoice(e.target.value)} disabled={noWarehouse}>
                {activeWarehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Tanggal pembelian" htmlFor="pu-date" required error={err(f.date)}>
              <Input id="pu-date" type="date" value={purchaseDate} max={today} invalid={Boolean(err(f.date))} onChange={(e) => setPurchaseDate(e.target.value)} />
            </Field>
            <Field label="No. faktur supplier" htmlFor="pu-inv" hint="Opsional. Mencegah faktur yang sama tercatat dua kali.">
              <Input id="pu-inv" value={invoiceNo} maxLength={60} onChange={(e) => setInvoiceNo(e.target.value)} />
            </Field>
          </div>

          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-800">Pembayaran</p>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Jenis pembayaran">
              {(['cash', 'credit'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={paymentType === t}
                  onClick={() => changeType(t)}
                  className={cn(
                    'h-10 rounded-md border text-sm font-medium',
                    paymentType === t ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
                  )}
                >
                  {t === 'cash' ? 'Tunai (lunas)' : 'Kredit (utang)'}
                </button>
              ))}
            </div>
          </div>

          {paymentType === 'credit' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Jatuh tempo"
                htmlFor="pu-due"
                error={err(f.due)}
                hint={supplier ? `Kosong = ${supplier.payment_term_days} hari sejak tanggal pembelian (termin supplier).` : 'Kosong = sesuai termin supplier.'}
              >
                <Input id="pu-due" type="date" value={dueDate} min={purchaseDate} invalid={Boolean(err(f.due))} onChange={(e) => setDueDate(e.target.value)} />
              </Field>
              <Field label="Uang muka (opsional)" htmlFor="pu-paid" error={err(f.paid)}>
                <Input
                  id="pu-paid"
                  inputMode="decimal"
                  placeholder="0"
                  value={paidAmount}
                  invalid={Boolean(err(f.paid))}
                  onChange={(e) => {
                    setPaidAmount(e.target.value)
                    if (payMethod === '' && e.target.value.trim() !== '') setPayMethod('cash')
                  }}
                />
              </Field>
            </div>
          )}

          {needMethod && (
            <Field label="Metode pembayaran" htmlFor="pu-method" required error={err(f.method)}>
              <Select id="pu-method" value={payMethod} invalid={Boolean(err(f.method))} onChange={(e) => setPayMethod(e.target.value as PayMethod | '')}>
                <option value="">Pilih metode…</option>
                {PAY_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {PAY_METHOD_LABEL[m]}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </Card>

        <Card className="space-y-3 p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-slate-900">Barang</h2>
          <ProductPicker onPick={addProduct} />

          {lines.length === 0 ? (
            <p
              className={cn(
                'rounded-lg border border-dashed px-4 py-8 text-center text-sm',
                showErrors && f.lines ? 'border-red-300 text-red-600' : 'border-slate-300 text-slate-500',
              )}
            >
              {showErrors && f.lines ? f.lines : 'Cari atau scan barang untuk menambahkannya ke faktur.'}
            </p>
          ) : (
            <ul className="space-y-3">
              {lines.map((l, i) => {
                const e = showErrors ? validation.lineErrors[l.key] : undefined
                const unitOptions = [{ unitId: l.baseUnitId, code: l.baseUnitCode, factor: 1 }, ...l.units]
                const landed = totals.landed[i] ?? 0
                const alloc = totals.allocation[i] ?? 0
                const lineTotal = round2(landed - alloc)
                return (
                  <li key={l.key} className={cn('rounded-lg border p-3', e ? 'border-red-300 bg-red-50/40' : 'border-slate-200')}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500">#{i + 1}</p>
                        <p className="truncate text-sm font-medium text-slate-900">{l.productLabel}</p>
                      </div>
                      <IconButton label={`Hapus ${l.productLabel}`} tone="danger" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                        <Trash2 className="size-4" aria-hidden />
                      </IconButton>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Field label="Jumlah" htmlFor={`q-${l.key}`} error={e?.quantity}>
                        <Input id={`q-${l.key}`} inputMode="decimal" value={l.quantity} invalid={Boolean(e?.quantity)} onChange={(ev) => patch(l.key, { quantity: ev.target.value })} />
                      </Field>
                      <Field label="Satuan" htmlFor={`u-${l.key}`}>
                        <Select id={`u-${l.key}`} value={l.unitId} onChange={(ev) => patch(l.key, { unitId: ev.target.value })}>
                          {unitOptions.map((u) => (
                            <option key={u.unitId} value={u.unitId}>
                              {u.code}
                              {u.factor !== 1 ? ` (×${u.factor})` : ''}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Harga beli / satuan" htmlFor={`p-${l.key}`} error={e?.unitPrice}>
                        <Input id={`p-${l.key}`} inputMode="decimal" value={l.unitPrice} invalid={Boolean(e?.unitPrice)} onChange={(ev) => patch(l.key, { unitPrice: ev.target.value })} />
                      </Field>
                      <Field label="Diskon baris (Rp)" htmlFor={`d-${l.key}`} error={e?.discount}>
                        <Input id={`d-${l.key}`} inputMode="decimal" placeholder="0" value={l.discount} invalid={Boolean(e?.discount)} onChange={(ev) => patch(l.key, { discount: ev.target.value })} />
                      </Field>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        Nilai baris <span className="font-medium text-slate-800 tabular-nums">{formatRupiah(lineTotal)}</span>
                      </span>
                      {alloc !== 0 && (
                        <span>
                          Masuk stok <span className="font-medium text-slate-800 tabular-nums">{formatRupiah(landed)}</span>
                        </span>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Diskon faktur (Rp)" htmlFor="pu-hd" error={err(f.discount)} hint="Dibagi ke semua barang sebanding nilainya.">
              <Input id="pu-hd" inputMode="decimal" placeholder="0" value={headerDiscount} invalid={Boolean(err(f.discount))} onChange={(e) => setHeaderDiscount(e.target.value)} />
            </Field>
            <Field label="Ongkir / biaya lain (Rp)" htmlFor="pu-oc" error={err(f.otherCost)} hint="Ikut menambah HPP barang.">
              <Input id="pu-oc" inputMode="decimal" placeholder="0" value={otherCost} invalid={Boolean(err(f.otherCost))} onChange={(e) => setOtherCost(e.target.value)} />
            </Field>
          </div>
          <Field label="Catatan" htmlFor="pu-notes">
            <Textarea id="pu-notes" rows={2} value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </Card>

        <Card className="space-y-1.5 p-4 text-sm sm:p-5">
          <Row label="Subtotal barang" value={formatRupiah(totals.subtotal)} />
          {hd > 0 && <Row label="Diskon faktur" value={`−${formatRupiah(hd)}`} />}
          {oc > 0 && <Row label="Ongkir / biaya lain" value={formatRupiah(oc)} />}
          <Row label="Total faktur" value={formatRupiah(totals.total)} strong />
          {paidNow > 0 && <Row label={paymentType === 'cash' ? 'Dibayar tunai' : 'Uang muka'} value={formatRupiah(paidNow)} />}
          {paymentType === 'credit' && <Row label="Sisa utang" value={formatRupiah(balance)} strong />}
        </Card>

        {showErrors && !validation.ok && <Notice tone="error">Periksa isian yang bertanda merah.</Notice>}
        {submitError && <Notice tone="error">{submitError}</Notice>}

        <div className="sticky bottom-20 z-10 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-md backdrop-blur lg:bottom-4">
          <p className="text-sm text-slate-600">
            Total <span className="font-semibold tabular-nums text-slate-900">{formatRupiah(totals.total)}</span>
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => navigate('/pembelian')} disabled={post.isPending}>
              Batal
            </Button>
            <Button type="submit" loading={post.isPending} disabled={noSupplier || noWarehouse}>
              <Plus className="size-4" aria-hidden />
              Simpan pembelian
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={strong ? 'font-semibold text-slate-900' : 'text-slate-600'}>{label}</span>
      <span className={cn('tabular-nums', strong ? 'text-base font-semibold text-slate-900' : 'text-slate-800')}>{value}</span>
    </div>
  )
}
