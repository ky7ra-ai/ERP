import {
  Building2,
  FolderTree,
  LayoutDashboard,
  Package,
  Ruler,
  ScrollText,
  ShieldCheck,
  Tags,
  Truck,
  Users,
  UserCog,
  Warehouse,
  type LucideIcon,
} from 'lucide-react'
import type { PermissionCode } from '@/lib/permissions'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  /** Cukup salah satu izin ini agar menu tampil. */
  any: PermissionCode[]
  /** true = hanya aktif pada kecocokan persis (untuk "/"). */
  end?: boolean
}

export interface NavGroup {
  label: string | null
  items: NavItem[]
}

export const NAV: NavGroup[] = [
  {
    label: null,
    items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard, any: ['dashboard.view'], end: true }],
  },
  {
    label: 'Katalog',
    items: [{ to: '/produk', label: 'Produk', icon: Package, any: ['products.view'] }],
  },
  {
    label: 'Master Data',
    items: [
      { to: '/master/satuan', label: 'Satuan', icon: Ruler, any: ['master.view'] },
      { to: '/master/kategori', label: 'Kategori', icon: FolderTree, any: ['master.view'] },
      { to: '/master/merek', label: 'Merek', icon: Tags, any: ['master.view'] },
      { to: '/master/gudang', label: 'Gudang', icon: Warehouse, any: ['master.view'] },
      { to: '/master/supplier', label: 'Supplier', icon: Truck, any: ['suppliers.view'] },
      { to: '/master/pelanggan', label: 'Pelanggan', icon: Users, any: ['customers.view'] },
    ],
  },
  {
    label: 'Pengaturan',
    items: [
      { to: '/pengaturan/perusahaan', label: 'Perusahaan', icon: Building2, any: ['settings.view'] },
      { to: '/pengaturan/pengguna', label: 'Pengguna', icon: UserCog, any: ['users.view'] },
      { to: '/pengaturan/role', label: 'Role & Izin', icon: ShieldCheck, any: ['roles.view'] },
      { to: '/pengaturan/audit', label: 'Audit Log', icon: ScrollText, any: ['audit.view'] },
    ],
  },
]

/** Menyaring menu sesuai izin; grup tanpa item dibuang. */
export function visibleNav(can: (code: PermissionCode) => boolean): NavGroup[] {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.any.some((c) => can(c))) })).filter(
    (g) => g.items.length > 0,
  )
}
