import { LayoutGrid, Package, ScanBarcode, UserRound, type LucideIcon } from 'lucide-react'

export interface Tab {
  to: string
  label: string
  icon: LucideIcon
  /** Awalan jalur yang membuat tab ini tampil aktif (selain `to`). */
  owns: string[]
}

/** Empat tab utama. Urutan = urutan di navbar. */
export const TABS: Tab[] = [
  { to: '/', label: 'Kasir', icon: ScanBarcode, owns: [] },
  {
    to: '/stok',
    label: 'Stok',
    icon: Package,
    owns: ['/produk', '/master/satuan', '/master/kategori', '/master/merek', '/master/gudang'],
  },
  { to: '/lainnya', label: 'Lainnya', icon: LayoutGrid, owns: ['/master/supplier', '/master/pelanggan'] },
  { to: '/akun', label: 'Akun', icon: UserRound, owns: ['/pengaturan'] },
]

function matches(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

/** Tab yang berisi halaman ini; null bila tidak ada yang cocok. */
export function activeTab(pathname: string): Tab | null {
  for (const tab of TABS) {
    if (tab.to === '/') {
      if (pathname === '/') return tab
      continue
    }
    if (matches(pathname, tab.to) || tab.owns.some((p) => matches(pathname, p))) return tab
  }
  return null
}
