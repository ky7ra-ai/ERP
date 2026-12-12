import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Archive, ArchiveRestore, Download, Package, Pencil, Plus, Search, Upload } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import { formatRupiah } from '@/lib/format'
import { toUserMessage } from '@/lib/errors'
import { useDebounced, useDocumentTitle } from '@/lib/hooks'
import { Button, IconButton } from '@/components/ui/button'
import { Select } from '@/components/ui/form'
import { ConfirmDialog } from '@/components/ui/modal'
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/components/ui/card'
import { Pagination, Table, TableWrap, Td, Th } from '@/components/ui/table'
import { useToast } from '@/components/ui/toast-context'
import { totalPages } from '@/lib/db'
import { useMasterList } from '@/features/master/crud'
import { SearchBox } from '@/features/master/shared'
import { descendantIds, sortedWithPaths } from '@/features/master/categories-tree'
import { exportProducts } from '@/features/products/export'
import { ImportDialog } from '@/features/products/ImportDialog'
import { PAGE_SIZE, useProductList, useSetProductStatus, type ListQueryArgs } from '@/features/products/queries'
import type { ProductListRow, ProductStatusFilter } from '@/features/products/types'
import type { Tables } from '@/types/database'

export function ProductsPage() {
  useDocumentTitle('Produk')
  const { can } = useAccess()
  const toast = useToast()
  const canCreate = can('products.create')
  const canUpdate = can('products.update')
  const canArchive = can('products.archive')
  const canImport = can('products.import')
  const canExport = can('products.export')
  const canViewCost = can('inventory.view_cost')

  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<ProductStatusFilter>('active')
  const [categoryId, setCategoryId] = useState('')
  const [brandId, setBrandId] = useState('')
  const [page, setPage] = useState(1)
  const [importOpen, setImportOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [archiving, setArchiving] = useState<ProductListRow | null>(null)
  const [restoring, setRestoring] = useState<ProductListRow | null>(null)
  const debouncedSearch = useDebounced(search)

  const categories = useMasterList<Tables<'categories'>>('categories', 'name')
  const brands = useMasterList<Tables<'brands'>>('brands', 'name')
  const categoryOptions = useMemo(() => (categories.data ? sortedWithPaths(categories.data) : []), [categories.data])

  const args: ListQueryArgs = useMemo(
    () => ({
      search: debouncedSearch,
      status,
      categoryId,
      brandId,
      page,
      categoryIds: categoryId && categories.data ? [...descendantIds(categoryId, categories.data)] : null,
    }),
    [debouncedSearch, status, categoryId, brandId, page, categories.data],
  )

  const list = useProductList(args)
  const setStatusMutation = useSetProductStatus()
  const rows = list.data?.rows ?? []
  const count = list.data?.count ?? 0
  const filtering = debouncedSearch.trim() !== '' || categoryId !== '' || brandId !== '' || status !== 'active'

  async function handleExport() {
    setExporting(true)
    try {
      const { count: n, truncated } = await exportProducts(args, canViewCost)
      if (n === 0) toast.info('Tidak ada produk untuk diekspor', 'Berkas hanya berisi judul kolom.')
      else toast.success('Ekspor selesai', truncated ? `${n} produk pertama diekspor (dibatasi).` : `${n} produk diekspor.`)
    } catch (e) {
      toast.error('Gagal mengekspor', toUserMessage(e))
    } finally {
      setExporting(false)
    }
  }

  async function changeStatus(row: ProductListRow, next: 'active' | 'archived', reason: string) {
    try {
      await setStatusMutation.mutateAsync({ id: row.id, status: next, reason: reason || undefined })
      toast.success(next === 'archived' ? 'Produk diarsipkan' : 'Produk diaktifkan kembali', row.name)
    } catch (e) {
      toast.error('Gagal mengubah status', toUserMessage(e))
    } finally {
      setArchiving(null)
      setRestoring(null)
    }
  }

  function resetPageThen<T>(setter: (v: T) => void) {
    return (v: T) => {
      setter(v)
      setPage(1)
    }
  }

  let body
  if (list.isPending) body = <LoadingBlock />
  else if (list.isError) body = <ErrorState error={list.error} onRetry={() => void list.refetch()} />
  else if (rows.length === 0)
    body = filtering ? (
      <EmptyState icon={Search} title="Tidak ada produk yang cocok" description="Ubah kata kunci atau filter." />
    ) : (
      <EmptyState
        icon={Package}
        title="Belum ada produk"
        description={canCreate || canImport ? 'Tambahkan produk satu per satu atau impor dari Excel.' : undefined}
        action={
          canCreate ? (
            <Link to="/produk/baru">
              <Button>
                <Plus className="size-4" aria-hidden />
                Tambah produk
              </Button>
            </Link>
          ) : undefined
        }
      />
    )
  else
    body = (
      <>
        <TableWrap>
          <Table>
            <thead>
              <tr>
                <Th>SKU</Th>
                <Th>Nama</Th>
                <Th>Kategori</Th>
                <Th>Satuan</Th>
                {canViewCost && <Th className="text-right">Modal</Th>}
                <Th className="text-right">Harga toko</Th>
                <Th>Status</Th>
                <Th className="text-right">Aksi</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className={p.status === 'archived' ? 'bg-slate-50/70 text-slate-500' : undefined}>
                  <Td className="font-mono text-xs font-semibold whitespace-nowrap">{p.sku}</Td>
                  <Td>
                    <Link to={`/produk/${p.id}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline">
                      {p.name}
                    </Link>
                    {p.barcode && <p className="text-xs text-slate-500">{p.barcode}</p>}
                  </Td>
                  <Td>
                    <p>{p.category ?? '—'}</p>
                    {p.brand && <p className="text-xs text-slate-500">{p.brand}</p>}
                  </Td>
                  <Td>{p.unitCode ?? '—'}</Td>
                  {canViewCost && <Td className="text-right tabular-nums">{formatRupiah(p.cost)}</Td>}
                  <Td className="text-right font-medium tabular-nums">{formatRupiah(p.prices.offline)}</Td>
                  <Td>
                    <Badge tone={p.status === 'active' ? 'green' : 'slate'}>{p.status === 'active' ? 'Aktif' : 'Diarsipkan'}</Badge>
                  </Td>
                  <Td>
                    <div className="flex items-center justify-end gap-0.5">
                      {canUpdate && (
                        <Link to={`/produk/${p.id}`} aria-label={`Ubah ${p.name}`} title={`Ubah ${p.name}`}>
                          <span className="inline-flex size-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900">
                            <Pencil className="size-4" aria-hidden />
                          </span>
                        </Link>
                      )}
                      {canArchive &&
                        (p.status === 'active' ? (
                          <IconButton label={`Arsipkan ${p.name}`} onClick={() => setArchiving(p)}>
                            <Archive className="size-4" />
                          </IconButton>
                        ) : (
                          <IconButton label={`Aktifkan kembali ${p.name}`} onClick={() => setRestoring(p)}>
                            <ArchiveRestore className="size-4" />
                          </IconButton>
                        ))}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
        <Pagination page={page} pageCount={totalPages(count)} total={count} pageSize={PAGE_SIZE} onPageChange={setPage} />
      </>
    )

  return (
    <div>
      <PageHeader
        title="Produk"
        description="Katalog barang, harga per kanal, satuan, dan foto."
        actions={
          <>
            {canImport && (
              <Button variant="secondary" onClick={() => setImportOpen(true)}>
                <Upload className="size-4" aria-hidden />
                Impor
              </Button>
            )}
            {canExport && (
              <Button variant="secondary" onClick={() => void handleExport()} loading={exporting}>
                <Download className="size-4" aria-hidden />
                Ekspor
              </Button>
            )}
            {canCreate && (
              <Link to="/produk/baru">
                <Button>
                  <Plus className="size-4" aria-hidden />
                  Produk baru
                </Button>
              </Link>
            )}
          </>
        }
      />

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-3">
          <SearchBox value={search} onChange={resetPageThen(setSearch)} placeholder="Cari SKU, nama, atau barcode…" />
          <Select
            aria-label="Filter kategori"
            value={categoryId}
            onChange={(e) => resetPageThen(setCategoryId)(e.target.value)}
            className="w-auto max-w-56"
          >
            <option value="">Semua kategori</option>
            {categoryOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.path}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter merek"
            value={brandId}
            onChange={(e) => resetPageThen(setBrandId)(e.target.value)}
            className="w-auto max-w-48"
          >
            <option value="">Semua merek</option>
            {(brands.data ?? []).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter status"
            value={status}
            onChange={(e) => resetPageThen(setStatus)(e.target.value as ProductStatusFilter)}
            className="w-auto"
          >
            <option value="active">Aktif</option>
            <option value="archived">Diarsipkan</option>
            <option value="all">Semua status</option>
          </Select>
        </div>
        {body}
      </Card>

      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} />

      <ConfirmDialog
        open={archiving !== null}
        onClose={() => setArchiving(null)}
        onConfirm={(reason) => archiving && void changeStatus(archiving, 'archived', reason)}
        title="Arsipkan produk?"
        description={
          archiving ? (
            <>
              <strong>{archiving.name}</strong> tidak akan muncul di pilihan transaksi baru, namun riwayatnya tetap tersimpan.
              Anda dapat mengaktifkannya kembali kapan saja.
            </>
          ) : null
        }
        confirmLabel="Arsipkan"
        reasonLabel="Alasan pengarsipan"
        reasonRequired
        busy={setStatusMutation.isPending}
      />
      <ConfirmDialog
        open={restoring !== null}
        onClose={() => setRestoring(null)}
        onConfirm={() => restoring && void changeStatus(restoring, 'active', '')}
        title="Aktifkan kembali produk?"
        description={restoring ? <><strong>{restoring.name}</strong> akan kembali tersedia untuk transaksi.</> : null}
        confirmLabel="Aktifkan"
        tone="primary"
        busy={setStatusMutation.isPending}
      />
    </div>
  )
}
