import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  BarChart3,
  Banknote,
  Boxes,
  HandCoins,
  Landmark,
  Package,
  PiggyBank,
  Receipt,
  TrendingUp,
  Truck,
  Users,
  Warehouse,
  type LucideIcon,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { unwrapAs } from '@/lib/db'
import { formatDateTime, formatRupiah } from '@/lib/format'
import { useAccess } from '@/auth/auth-context'
import { Badge, Card, EmptyState, ErrorState, LoadingBlock } from '@/components/ui/card'
import { Table, TableWrap, Td, Th } from '@/components/ui/table'
import type { PermissionCode } from '@/lib/permissions'
import { useStockSummary } from '@/features/stock/queries'
import { useSupplierPayables } from '@/features/purchasing/queries'

interface StatDef {
  key: string
  label: string
  icon: LucideIcon
  permission: PermissionCode
  to: string
  count: () => Promise<number>
}

async function countOf(
  q: PromiseLike<{ count: number | null; error: { message: string } | null }>,
): Promise<number> {
  const { count, error } = await q
  if (error) throw error
  return count ?? 0
}

const STATS: StatDef[] = [
  {
    key: 'products',
    label: 'Produk aktif',
    icon: Package,
    permission: 'products.view',
    to: '/produk',
    count: () =>
      countOf(supabase.from('products').select('id', { count: 'exact', head: true }).eq('status', 'active')),
  },
  {
    key: 'customers',
    label: 'Pelanggan aktif',
    icon: Users,
    permission: 'customers.view',
    to: '/master/pelanggan',
    count: () =>
      countOf(supabase.from('customers').select('id', { count: 'exact', head: true }).eq('is_active', true)),
  },
  {
    key: 'suppliers',
    label: 'Supplier aktif',
    icon: Truck,
    permission: 'suppliers.view',
    to: '/master/supplier',
    count: () =>
      countOf(supabase.from('suppliers').select('id', { count: 'exact', head: true }).eq('is_active', true)),
  },
  {
    key: 'warehouses',
    label: 'Gudang aktif',
    icon: Warehouse,
    permission: 'master.view',
    to: '/master/gudang',
    count: () =>
      countOf(supabase.from('warehouses').select('id', { count: 'exact', head: true }).eq('is_active', true)),
  },
]

function StatCard({ def }: { def: StatDef }) {
  const { data, isPending, isError } = useQuery({ queryKey: ['dashboard', 'count', def.key], queryFn: def.count })
  return (
    <Link
      to={def.to}
      className="group rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-brand-400 active:bg-brand-50"
    >
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600">{def.label}</p>
        <def.icon className="size-5 text-slate-400 group-hover:text-brand-600" aria-hidden />
      </div>
      <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
        {isPending ? <span className="text-slate-300">…</span> : isError ? <span className="text-red-600">!</span> : data}
      </p>
    </Link>
  )
}

interface PriceChange {
  id: string
  price_type: string
  old_price: number | null
  new_price: number
  changed_at: string
  products: { sku: string; name: string } | null
}

const PRICE_LABEL: Record<string, string> = {
  cost: 'Harga pokok',
  offline: 'Harga toko',
  shopee: 'Harga Shopee',
  tokopedia: 'Harga Tokopedia',
}

function RecentPriceChanges() {
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['dashboard', 'price-changes'],
    queryFn: async () =>
      unwrapAs<PriceChange[]>(
        await supabase
          .from('product_price_history')
          .select('id,price_type,old_price,new_price,changed_at,products(sku,name)')
          .order('changed_at', { ascending: false })
          .limit(8),
      ),
  })

  let body: ReactNode
  if (isPending) body = <LoadingBlock />
  else if (isError) body = <ErrorState error={error} onRetry={() => void refetch()} />
  else if (data.length === 0)
    body = <EmptyState icon={Package} title="Belum ada perubahan harga" description="Perubahan harga produk akan tampil di sini." />
  else
    body = (
      <TableWrap>
        <Table>
          <thead>
            <tr>
              <Th>Produk</Th>
              <Th>Jenis</Th>
              <Th className="text-right">Sebelum</Th>
              <Th className="text-right">Sesudah</Th>
              <Th>Waktu</Th>
            </tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr key={r.id}>
                <Td>
                  <p className="font-medium">{r.products?.name ?? '—'}</p>
                  <p className="text-xs text-slate-500">{r.products?.sku ?? ''}</p>
                </Td>
                <Td>{PRICE_LABEL[r.price_type] ?? r.price_type}</Td>
                <Td className="text-right tabular-nums">{formatRupiah(r.old_price)}</Td>
                <Td className="text-right font-medium tabular-nums">{formatRupiah(r.new_price)}</Td>
                <Td className="whitespace-nowrap">{formatDateTime(r.changed_at)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableWrap>
    )

  return (
    <Card>
      <div className="border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">Perubahan harga terbaru</h2>
      </div>
      {body}
    </Card>
  )
}

interface KpiDef {
  label: string
  icon: LucideIcon
  /** Modul yang menyediakan angka ini. */
  source: string
  primary?: boolean
  /** Angka nyata bila modulnya sudah aktif; selain itu tampil "—". */
  live?: { value: string; note: string }
}

// Angka ini bergantung pada tabel transaksi yang belum ada; tampil "—" dan diberi label sumbernya
// agar tidak terbaca sebagai Rp 0 yang sebenarnya.
const KPIS: KpiDef[] = [
  { label: 'Penjualan hari ini', icon: Receipt, source: 'Kasir', primary: true },
  { label: 'Keuntungan', icon: TrendingUp, source: 'Kasir & HPP', primary: true },
  { label: 'HPP', icon: Boxes, source: 'Stok' },
  { label: 'Nilai stok', icon: Package, source: 'Stok' },
  { label: 'Kas & bank', icon: Banknote, source: 'Keuangan' },
  { label: 'Utang', icon: HandCoins, source: 'Pembelian' },
  { label: 'Piutang', icon: Landmark, source: 'Kasir' },
]

function KpiCard({ def }: { def: KpiDef }) {
  return (
    <div
      className={
        def.primary
          ? 'col-span-2 rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 p-4 text-white shadow-md shadow-brand-500/20 sm:col-span-1'
          : 'rounded-2xl border border-slate-200 bg-white p-4 shadow-xs'
      }
    >
      <div className="flex items-center justify-between gap-2">
        <p className={def.primary ? 'text-sm text-brand-100' : 'text-sm text-slate-600'}>{def.label}</p>
        <def.icon className={def.primary ? 'size-5 text-brand-100' : 'size-5 text-brand-500'} aria-hidden />
      </div>
      {def.live ? (
        <>
          <p className={`mt-2 truncate text-2xl font-semibold tabular-nums ${def.primary ? 'text-white' : 'text-slate-900'}`}>{def.live.value}</p>
          <p className={`mt-1 text-xs ${def.primary ? 'text-brand-100' : 'text-slate-500'}`}>{def.live.note}</p>
        </>
      ) : (
        <>
          <p className={`mt-2 text-2xl font-semibold tabular-nums ${def.primary ? 'text-white' : 'text-slate-300'}`}>—</p>
          <p className={`mt-1 text-xs ${def.primary ? 'text-brand-100' : 'text-slate-400'}`}>Aktif setelah modul {def.source}</p>
        </>
      )}
    </div>
  )
}

function SalesChartPlaceholder() {
  const days = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
  const heights = [35, 55, 40, 70, 50, 85, 60]
  return (
    <Card className="rounded-2xl p-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <BarChart3 className="size-4 text-brand-500" aria-hidden /> Grafik penjualan 7 hari
        </h2>
        <Badge tone="blue">Segera</Badge>
      </div>
      <div className="mt-4 flex h-32 items-end gap-2" aria-hidden>
        {heights.map((h, i) => (
          <div key={days[i]} className="flex flex-1 flex-col items-center gap-1">
            <div className="w-full rounded-t-md bg-brand-100" style={{ height: `${h}%` }} />
            <span className="text-[10px] text-slate-400">{days[i]}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-center text-xs text-slate-500">Contoh tampilan. Grafik terisi setelah ada transaksi kasir.</p>
    </Card>
  )
}

function TopProductsPlaceholder() {
  return (
    <Card className="rounded-2xl">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">Produk terlaris</h2>
        <Badge tone="blue">Segera</Badge>
      </div>
      <EmptyState icon={PiggyBank} title="Belum ada penjualan" description="Produk terlaris muncul setelah ada transaksi kasir." />
    </Card>
  )
}

/** Isi dashboard; ditempatkan di bawah blok POS pada tab Kasir. */
export function DashboardSections() {
  const { can } = useAccess()
  const stats = STATS.filter((s) => can(s.permission))
  const stock = useStockSummary('', can('inventory.view'))
  const stockValue = stock.data?.totalValue
  const payables = useSupplierPayables(can('purchases.view'))
  const kpis = KPIS.map((k) => {
    if (k.label === 'Nilai stok' && stock.data && stockValue !== null && stockValue !== undefined) {
      return {
        ...k,
        live: {
          value: formatRupiah(stockValue),
          note: `${stock.data.inStockCount} barang tersedia${stock.data.lowStock > 0 ? ` · ${stock.data.lowStock} menipis` : ''}`,
        },
      }
    }
    if (k.label === 'Utang' && payables.data) {
      const owed = payables.data.reduce((s, r) => s + r.balanceDue, 0)
      const overdue = payables.data.reduce((s, r) => s + r.overdueAmount, 0)
      return {
        ...k,
        live: {
          value: formatRupiah(owed),
          note: overdue > 0 ? `${formatRupiah(overdue)} jatuh tempo` : 'Utang ke supplier',
        },
      }
    }
    return k
  })

  return (
    <div className="space-y-5">
      <section aria-label="Ringkasan bisnis">
        <h2 className="mb-2 px-1 text-xs font-semibold tracking-wider text-slate-500 uppercase">Ringkasan</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {kpis.map((k) => (
            <KpiCard key={k.label} def={k} />
          ))}
        </div>
      </section>

      <SalesChartPlaceholder />
      <TopProductsPlaceholder />

      {stats.length > 0 && (
        <section aria-label="Data master">
          <h2 className="mb-2 px-1 text-xs font-semibold tracking-wider text-slate-500 uppercase">Data master</h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {stats.map((s) => (
              <StatCard key={s.key} def={s} />
            ))}
          </div>
        </section>
      )}

      {can('products.view') && <RecentPriceChanges />}
    </div>
  )
}
