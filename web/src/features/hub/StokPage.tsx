import { Boxes, ClipboardCheck, FolderTree, History, PackageMinus, PackagePlus, Package, Ruler, Tags, Warehouse, Calculator, Layers } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import { PageHeader } from '@/components/ui/card'
import { useDocumentTitle } from '@/lib/hooks'
import { HubSection } from '@/features/hub/Hub'

export function StokPage() {
  useDocumentTitle('Stok')
  const { can } = useAccess()
  const master = can('master.view')

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Stok" description="Produk, harga, dan persediaan barang." />
      <HubSection
        title="Manajemen Produk"
        entries={[
          can('products.view') ? { to: '/produk', label: 'Daftar produk', description: 'SKU, barcode, harga modal & jual, impor/ekspor Excel', icon: Package } : null,
          can('products.create') ? { to: '/produk/baru', label: 'Tambah produk', description: 'SKU dibuat otomatis', icon: PackagePlus } : null,
          master ? { to: '/master/kategori', label: 'Kategori', icon: FolderTree } : null,
          master ? { to: '/master/merek', label: 'Merek', icon: Tags } : null,
          master ? { to: '/master/satuan', label: 'Satuan', icon: Ruler } : null,
          master ? { to: '/master/gudang', label: 'Gudang & lokasi rak', icon: Warehouse } : null,
        ]}
      />
      <HubSection
        title="Manajemen Stok"
        entries={[
          { label: 'Stok masuk', icon: PackagePlus, soon: true },
          { label: 'Stok keluar', icon: PackageMinus, soon: true },
          { label: 'Stok tersedia', icon: Boxes, soon: true },
          { label: 'Kartu stok & riwayat mutasi', icon: History, soon: true },
          { label: 'Stock opname & penyesuaian', icon: ClipboardCheck, soon: true },
          { label: 'Perhitungan HPP otomatis', icon: Calculator, soon: true },
        ]}
      />
      <p className="flex items-center gap-2 px-1 text-xs text-slate-500">
        <Layers className="size-4" aria-hidden /> Menu bertanda &ldquo;Segera&rdquo; dibangun pada tahap berikutnya.
      </p>
    </div>
  )
}
