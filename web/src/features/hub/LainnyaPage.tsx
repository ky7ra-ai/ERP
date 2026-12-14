import { BookOpen, Banknote, BarChart3, Calculator, FileText, HandCoins, Landmark, PackageCheck, ReceiptText, Scale, Truck, Undo2, Users, Wallet } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import { PageHeader } from '@/components/ui/card'
import { useDocumentTitle } from '@/lib/hooks'
import { HubSection } from '@/features/hub/Hub'

export function LainnyaPage() {
  useDocumentTitle('Lainnya')
  const { can } = useAccess()

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Lainnya" description="Pembelian, keuangan, akuntansi, dan laporan." />
      <HubSection
        title="Pembelian Barang"
        entries={[
          can('suppliers.view') ? { to: '/master/supplier', label: 'Supplier', description: 'Pengelolaan data supplier', icon: Truck } : null,
          { label: 'Pencatatan pembelian', description: 'Tunai atau kredit', icon: ReceiptText, soon: true },
          { label: 'Penerimaan barang', icon: PackageCheck, soon: true },
          { label: 'Retur pembelian', icon: Undo2, soon: true },
        ]}
      />
      <HubSection
        title="Data Mitra"
        entries={[can('customers.view') ? { to: '/master/pelanggan', label: 'Pelanggan', icon: Users } : null]}
      />
      <HubSection
        title="Keuangan"
        entries={[
          { label: 'Kas & rekening bank', icon: Landmark, soon: true },
          { label: 'Pemasukan, pengeluaran & biaya operasional', icon: Wallet, soon: true },
          { label: 'Utang & piutang', icon: HandCoins, soon: true },
        ]}
      />
      <HubSection
        title="Akuntansi"
        entries={[
          { label: 'Jurnal otomatis', icon: FileText, soon: true },
          { label: 'Buku besar', icon: BookOpen, soon: true },
          { label: 'Laba rugi, neraca & arus kas', icon: Scale, soon: true },
        ]}
      />
      <HubSection
        title="Laporan Bisnis"
        entries={[
          { label: 'Penjualan, pembelian & keuntungan', icon: BarChart3, soon: true },
          { label: 'Stok & keuangan', icon: Calculator, soon: true },
          { label: 'Ekspor Excel & PDF', icon: Banknote, soon: true },
        ]}
      />
    </div>
  )
}
