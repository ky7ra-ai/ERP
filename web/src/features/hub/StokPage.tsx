import { Boxes, ClipboardCheck, FolderTree, History, ListChecks, PackageMinus, PackagePlus, Package, Ruler, SlidersHorizontal, Tags, Warehouse } from 'lucide-react'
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
          can('inventory.view') ? { to: '/stok/tersedia', label: 'Stok tersedia', description: 'Jumlah, stok menipis/habis, nilai & HPP', icon: Boxes } : null,
          can('inventory.receive') ? { to: '/stok/masuk', label: 'Stok masuk', description: 'Catat barang masuk, HPP otomatis', icon: PackagePlus } : null,
          can('inventory.adjust') ? { to: '/stok/keluar', label: 'Stok keluar', description: 'Rusak, hilang, pemakaian sendiri', icon: PackageMinus } : null,
          can('inventory.stockcard') ? { to: '/stok/riwayat', label: 'Riwayat mutasi & kartu stok', description: 'Semua pergerakan stok per barang', icon: History } : null,
          can('stocktake.view') ? { to: '/stok/opname', label: 'Stock opname', description: 'Hitung fisik lalu sesuaikan stok', icon: ClipboardCheck } : null,
          can('inventory.adjust') ? { to: '/stok/penyesuaian', label: 'Penyesuaian stok', description: 'Koreksi tambah/kurang dengan alasan', icon: SlidersHorizontal } : null,
          can('inventory.receive') ? { to: '/stok/saldo-awal', label: 'Saldo awal', description: 'Stok awal saat mulai memakai aplikasi', icon: ListChecks } : null,
        ]}
      />
    </div>
  )
}
