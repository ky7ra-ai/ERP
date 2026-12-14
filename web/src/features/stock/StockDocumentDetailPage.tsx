import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { formatDateOnly, formatDateTime, formatNumber, formatRupiah } from '@/lib/format'
import { useDocumentTitle } from '@/lib/hooks'
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/components/ui/card'
import { useStockDocument } from '@/features/stock/queries'
import { DOC_TYPE_LABEL, formatSignedQty } from '@/features/stock/stock-utils'

export function StockDocumentDetailPage() {
  const { id } = useParams()
  const doc = useStockDocument(id)
  useDocumentTitle(doc.data ? doc.data.docNumber : 'Dokumen stok')

  if (doc.isPending) return <LoadingBlock />
  if (doc.isError) return <ErrorState error={doc.error} onRetry={() => void doc.refetch()} />
  const d = doc.data
  if (!d) return <EmptyState title="Dokumen tidak ditemukan" description="Dokumen tidak ada atau Anda tidak berwenang melihatnya." />

  const showCost = d.lines.some((l) => l.unitCost !== null)

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/stok/riwayat" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Riwayat mutasi
      </Link>
      <PageHeader title={d.docNumber} description={`${DOC_TYPE_LABEL[d.docType] ?? d.docType} · ${d.warehouseName}`} actions={<Badge tone="green">Diposting</Badge>} />

      <Card className="mb-4 grid gap-3 p-4 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs text-slate-500">Tanggal dokumen</p>
          <p className="font-medium">{formatDateOnly(d.docDate)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Dicatat</p>
          <p className="font-medium">{formatDateTime(d.createdAt)}</p>
        </div>
        {d.reason && (
          <div className="sm:col-span-2">
            <p className="text-xs text-slate-500">Alasan / keterangan</p>
            <p className="font-medium">{d.reason}</p>
          </div>
        )}
        {d.notes && (
          <div className="sm:col-span-2">
            <p className="text-xs text-slate-500">Catatan</p>
            <p>{d.notes}</p>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <ul className="divide-y divide-slate-100">
          {d.lines.map((l) => (
            <li key={l.id} className="flex items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">{l.name}</p>
                <p className="text-xs text-slate-500">
                  {l.sku}
                  {l.factor !== 1 ? ` · 1 ${l.unitCode} = ${formatNumber(l.factor)} satuan dasar` : ''}
                </p>
                {l.note && <p className="mt-1 text-xs text-slate-500">{l.note}</p>}
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold tabular-nums">
                  {formatSignedQty(l.quantity, formatNumber)} <span className="font-normal text-slate-500">{l.unitCode}</span>
                </p>
                {l.factor !== 1 && (
                  <p className="text-xs text-slate-500 tabular-nums">{formatSignedQty(l.qtyBase, formatNumber)} dasar</p>
                )}
                {showCost && l.unitCost !== null && <p className="text-xs text-slate-400 tabular-nums">@ {formatRupiah(l.unitCost)} / dasar</p>}
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <p className="mt-3 text-xs text-slate-500">Dokumen stok tidak dapat diubah. Koreksi dilakukan dengan penyesuaian atau opname.</p>
    </div>
  )
}
