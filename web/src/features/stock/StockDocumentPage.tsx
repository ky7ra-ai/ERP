import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ClipboardList, PackageMinus, PackagePlus, Plus, SlidersHorizontal, Trash2, type LucideIcon } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import { toUserMessage } from '@/lib/errors'
import { useDocumentTitle } from '@/lib/hooks'
import { Button, IconButton } from '@/components/ui/button'
import { Card, Notice, PageHeader, LoadingBlock } from '@/components/ui/card'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { cn } from '@/lib/cn'
import { useMasterList } from '@/features/master/crud'
import { ProductPicker } from '@/features/stock/ProductPicker'
import { usePostStockDocument, type ProductPick } from '@/features/stock/queries'
import {
  buildLinesPayload,
  newIdempotencyKey,
  parseQty,
  reasonRequired,
  takesCost,
  validateLines,
  type LineDraft,
  type PostableDocType,
} from '@/features/stock/stock-utils'
import { toInputNumber } from '@/lib/format'
import type { Tables } from '@/types/database'

interface TypeConfig {
  title: string
  description: string
  icon: LucideIcon
  submit: string
  reasonLabel: string
  reasonHints: string[]
  qtyLabel: string
}

const CONFIG: Record<PostableDocType, TypeConfig> = {
  receipt: {
    title: 'Stok masuk',
    description: 'Catat barang yang masuk ke gudang. HPP dihitung otomatis (rata-rata bergerak).',
    icon: PackagePlus,
    submit: 'Simpan stok masuk',
    reasonLabel: 'Keterangan',
    reasonHints: [],
    qtyLabel: 'Jumlah masuk',
  },
  issue: {
    title: 'Stok keluar',
    description: 'Catat barang yang keluar di luar penjualan (rusak, hilang, pemakaian sendiri, dll.).',
    icon: PackageMinus,
    submit: 'Simpan stok keluar',
    reasonLabel: 'Alasan',
    reasonHints: ['Rusak', 'Hilang', 'Kedaluwarsa', 'Pemakaian sendiri', 'Sampel'],
    qtyLabel: 'Jumlah keluar',
  },
  adjustment: {
    title: 'Penyesuaian stok',
    description: 'Koreksi stok. Isi jumlah positif untuk menambah, negatif (mis. -2) untuk mengurangi.',
    icon: SlidersHorizontal,
    submit: 'Simpan penyesuaian',
    reasonLabel: 'Alasan',
    reasonHints: ['Koreksi salah input', 'Barang ditemukan', 'Selisih hitung'],
    qtyLabel: 'Jumlah (+/−)',
  },
  opening: {
    title: 'Saldo awal',
    description: 'Stok awal saat mulai memakai aplikasi. Hanya untuk barang yang belum punya riwayat stok di gudang ini.',
    icon: ClipboardList,
    submit: 'Simpan saldo awal',
    reasonLabel: 'Keterangan',
    reasonHints: [],
    qtyLabel: 'Jumlah awal',
  },
}

type Line = LineDraft & { units: ProductPick['units']; baseUnitCode: string }

function todayJakarta(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
}

export function StockDocumentPage({ type }: { type: PostableDocType }) {
  const cfg = CONFIG[type]
  useDocumentTitle(cfg.title)
  const navigate = useNavigate()
  const toast = useToast()
  const { can } = useAccess()
  const post = usePostStockDocument()

  const warehouses = useMasterList<Tables<'warehouses'>>('warehouses', 'name')
  const active = useMemo(() => (warehouses.data ?? []).filter((w) => w.is_active), [warehouses.data])

  const [warehouseChoice, setWarehouseChoice] = useState('')
  const warehouseId = warehouseChoice !== '' ? warehouseChoice : (active.find((w) => w.is_default) ?? active[0])?.id ?? ''
  const [docDate, setDocDate] = useState(todayJakarta)
  const [reason, setReason] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [showErrors, setShowErrors] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const validation = useMemo(() => validateLines(type, lines), [type, lines])
  const needReason = reasonRequired(type)
  const reasonMissing = needReason && reason.trim() === ''
  const showCost = takesCost(type)
  const canSeeCost = can('inventory.view_cost')

  // Kunci idempotensi tetap selama isi formulir sama (coba ulang aman), berganti bila isi berubah.
  const signature = JSON.stringify({ type, warehouseId, docDate, reason, notes, lines })
  const idemKey = useMemo(() => newIdempotencyKey(), [signature]) // eslint-disable-line react-hooks/exhaustive-deps

  function addProduct(p: ProductPick) {
    setSubmitError(null)
    const existing = lines.find((l) => l.productId === p.id)
    if (existing) {
      if (type === 'adjustment') {
        toast.info('Barang sudah ada di daftar', p.name)
        return
      }
      setLines((ls) =>
        ls.map((l) => (l.key === existing.key ? { ...l, quantity: toInputNumber((parseQty(l.quantity) ?? 0) + 1) } : l)),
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
        quantity: type === 'adjustment' ? '' : '1',
        unitCost: '',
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

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setShowErrors(true)
    setSubmitError(null)
    if (!validation.ok || reasonMissing || warehouseId === '') return
    try {
      const result = await post.mutateAsync({
        type,
        warehouseId,
        lines: buildLinesPayload(type, lines),
        docDate,
        reason,
        notes,
        idempotencyKey: idemKey,
      })
      toast.success(`${cfg.title} tersimpan`, result.docNumber ?? undefined)
      navigate(result.documentId ? `/stok/dokumen/${result.documentId}` : '/stok/tersedia', { replace: true })
    } catch (err) {
      setSubmitError(toUserMessage(err))
    }
  }

  if (warehouses.isPending) return <LoadingBlock />
  const noWarehouse = active.length === 0

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/stok" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Stok
      </Link>
      <PageHeader title={cfg.title} description={cfg.description} />

      {noWarehouse && (
        <Notice tone="warning" className="mb-4">
          Belum ada gudang aktif. Tambahkan gudang di menu Stok → Gudang.
        </Notice>
      )}

      <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
        <Card className="space-y-4 p-4 sm:p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Gudang" htmlFor="doc-wh" required>
              <Select id="doc-wh" value={warehouseId} onChange={(e) => setWarehouseChoice(e.target.value)} disabled={noWarehouse}>
                {active.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Tanggal" htmlFor="doc-date" required>
              <Input id="doc-date" type="date" value={docDate} max={todayJakarta()} onChange={(e) => setDocDate(e.target.value)} />
            </Field>
          </div>
          <Field
            label={cfg.reasonLabel}
            htmlFor="doc-reason"
            required={needReason}
            error={showErrors && reasonMissing ? 'Alasan wajib diisi.' : undefined}
          >
            <Input
              id="doc-reason"
              list={cfg.reasonHints.length > 0 ? 'doc-reason-hints' : undefined}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              invalid={showErrors && reasonMissing}
              maxLength={200}
            />
            {cfg.reasonHints.length > 0 && (
              <datalist id="doc-reason-hints">
                {cfg.reasonHints.map((h) => (
                  <option key={h} value={h} />
                ))}
              </datalist>
            )}
          </Field>
        </Card>

        <Card className="space-y-3 p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-slate-900">Barang</h2>
          <ProductPicker onPick={addProduct} />

          {lines.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
              Cari atau scan barang untuk menambahkannya ke daftar.
            </p>
          ) : (
            <ul className="space-y-3">
              {lines.map((l, i) => {
                const err = showErrors ? validation.errors[l.key] : undefined
                const unitOptions = [{ unitId: l.baseUnitId, code: l.baseUnitCode, factor: 1 }, ...l.units]
                return (
                  <li key={l.key} className={cn('rounded-lg border p-3', err ? 'border-red-300 bg-red-50/40' : 'border-slate-200')}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500">#{i + 1}</p>
                        <p className="truncate text-sm font-medium text-slate-900">{l.productLabel}</p>
                        {err?.product && <p className="text-xs font-medium text-red-600">{err.product}</p>}
                      </div>
                      <IconButton
                        label={`Hapus ${l.productLabel}`}
                        tone="danger"
                        onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </IconButton>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Field label={cfg.qtyLabel} htmlFor={`q-${l.key}`} error={err?.quantity}>
                        <Input
                          id={`q-${l.key}`}
                          inputMode="decimal"
                          value={l.quantity}
                          onChange={(e) => patch(l.key, { quantity: e.target.value })}
                          invalid={Boolean(err?.quantity)}
                        />
                      </Field>
                      <Field label="Satuan" htmlFor={`u-${l.key}`}>
                        <Select id={`u-${l.key}`} value={l.unitId} onChange={(e) => patch(l.key, { unitId: e.target.value })}>
                          {unitOptions.map((u) => (
                            <option key={u.unitId} value={u.unitId}>
                              {u.code}
                              {u.factor !== 1 ? ` (×${u.factor})` : ''}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      {showCost && (
                        <Field label="Harga modal / satuan" htmlFor={`c-${l.key}`} error={err?.unitCost} className="col-span-2 sm:col-span-1">
                          <Input
                            id={`c-${l.key}`}
                            inputMode="decimal"
                            placeholder={canSeeCost ? 'Kosong = HPP berjalan' : 'Opsional'}
                            value={l.unitCost}
                            onChange={(e) => patch(l.key, { unitCost: e.target.value })}
                            invalid={Boolean(err?.unitCost)}
                          />
                        </Field>
                      )}
                      <Field label="Catatan" htmlFor={`n-${l.key}`} className="col-span-2 sm:col-span-1">
                        <Input id={`n-${l.key}`} value={l.note} maxLength={200} onChange={(e) => patch(l.key, { note: e.target.value })} />
                      </Field>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          <Field label="Catatan dokumen" htmlFor="doc-notes">
            <Textarea id="doc-notes" rows={2} value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </Card>

        {showErrors && validation.message && lines.length === 0 && <Notice tone="error">{validation.message}</Notice>}
        {submitError && <Notice tone="error">{submitError}</Notice>}

        <div className="sticky bottom-20 z-10 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-md backdrop-blur lg:bottom-4">
          <p className="text-sm text-slate-600">
            <span className="font-semibold tabular-nums text-slate-900">{lines.length}</span> baris
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => navigate('/stok')} disabled={post.isPending}>
              Batal
            </Button>
            <Button type="submit" loading={post.isPending} disabled={noWarehouse}>
              <Plus className="size-4" aria-hidden />
              {cfg.submit}
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}
