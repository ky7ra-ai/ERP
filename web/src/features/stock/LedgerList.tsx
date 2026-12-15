import { Link } from 'react-router-dom'
import { cn } from '@/lib/cn'
import { formatDateOnly, formatNumber, formatRupiah } from '@/lib/format'
import { Badge } from '@/components/ui/card'
import type { LedgerRow } from '@/features/stock/queries'
import { formatSignedQty, movementLabel } from '@/features/stock/stock-utils'

/** Daftar mutasi stok (dipakai Kartu Stok dan Riwayat Mutasi). */
export function LedgerList({ rows, showProduct }: { rows: LedgerRow[]; showProduct: boolean }) {
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map((r) => {
        const inbound = r.qtyChange > 0
        return (
          <li key={r.id} className="px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                {showProduct && <p className="truncate text-sm font-medium text-slate-900">{r.productName}</p>}
                <p className={cn('flex flex-wrap items-center gap-2 text-sm', showProduct ? 'text-slate-600' : 'text-slate-900')}>
                  <Badge tone={inbound ? 'green' : 'red'}>{movementLabel(r.movementType)}</Badge>
                  <span className="text-xs text-slate-500">{formatDateOnly(r.movementDate)}</span>
                  {r.docNumber && (
                    <Link to={`/stok/dokumen/${r.documentId}`} className="text-xs text-brand-600 hover:underline">
                      {r.docNumber}
                    </Link>
                  )}
                </p>
                {r.reason && <p className="mt-1 truncate text-xs text-slate-500">{r.reason}</p>}
                <p className="mt-0.5 text-xs text-slate-400">
                  {r.sku}
                  {r.warehouseName ? ` · ${r.warehouseName}` : ''}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className={cn('text-sm font-semibold tabular-nums', inbound ? 'text-emerald-700' : 'text-red-700')}>
                  {formatSignedQty(r.qtyChange, formatNumber)}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">Saldo {formatNumber(r.balanceQty)}</p>
                {r.unitCost !== null && <p className="text-xs text-slate-400 tabular-nums">@ {formatRupiah(r.unitCost)}</p>}
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
