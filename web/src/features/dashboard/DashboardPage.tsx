import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Package, PackagePlus, Truck, Users, Warehouse, type LucideIcon } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { unwrapAs } from '@/lib/db'
import { formatDateTime, formatRupiah } from '@/lib/format'
import { useDocumentTitle } from '@/lib/hooks'
import { useAccess } from '@/auth/auth-context'
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader, Notice } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Table, TableWrap, Td, Th } from '@/components/ui/table'
import type { PermissionCode } from '@/lib/permissions'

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
      className="group rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-brand-400"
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

export function DashboardPage() {
  useDocumentTitle('Dashboard')
  const { access, can } = useAccess()
  const stats = STATS.filter((s) => can(s.permission))

  return (
    <div>
      <PageHeader
        title={`Halo, ${access.fullName.split(/\s+/)[0] || 'Pengguna'}`}
        description={access.companyName}
        actions={
          can('products.create') ? (
            <Link to="/produk/baru">
              <Button>
                <PackagePlus className="size-4" aria-hidden />
                Produk baru
              </Button>
            </Link>
          ) : undefined
        }
      />

      {stats.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map((s) => (
            <StatCard key={s.key} def={s} />
          ))}
        </div>
      )}

      <div className="mt-6 space-y-6">
        {can('products.view') && <RecentPriceChanges />}
        <Notice tone="info">
          Penjualan, pembelian, dan stok akan tersedia pada tahap berikutnya. Saat ini modul yang aktif adalah
          katalog produk, master data, dan pengaturan pengguna.
        </Notice>
      </div>
    </div>
  )
}
