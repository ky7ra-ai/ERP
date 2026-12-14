import { ScanBarcode, Search } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import { Badge } from '@/components/ui/card'
import { useDocumentTitle } from '@/lib/hooks'
import { DashboardSections } from '@/features/dashboard/DashboardPage'

/** Tab Kasir: blok POS di atas, Dashboard di bawahnya. */
export function KasirPage() {
  useDocumentTitle('Kasir')
  const { access, can } = useAccess()
  const firstName = access.fullName.split(/\s+/)[0] || 'Pengguna'

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-5">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Halo, {firstName}</h1>
        <p className="mt-0.5 text-sm text-slate-600">{access.companyName}</p>
      </div>

      <section aria-label="POS / Kasir" className="mb-6 rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50 to-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">POS / Kasir</h2>
          <Badge tone="blue">Segera</Badge>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 opacity-70">
          <Search className="size-4 text-slate-400" aria-hidden />
          <input
            disabled
            aria-label="Cari barang (belum aktif)"
            placeholder="Ketik kode atau nama barang"
            className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </div>
        <button
          type="button"
          disabled
          className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-500 text-sm font-semibold text-white opacity-60"
        >
          <ScanBarcode className="size-5" aria-hidden /> Scan pakai kamera
        </button>
        <p className="mt-3 text-xs text-slate-500">
          Pencarian, scan barcode, keranjang, diskon, pembayaran, cetak struk, dan retur dibangun pada tahap Kasir.
        </p>
      </section>

      {can('dashboard.view') && (
        <>
          <h2 className="mb-3 text-lg font-semibold tracking-tight text-slate-900">Dashboard</h2>
          <DashboardSections />
        </>
      )}
    </div>
  )
}
