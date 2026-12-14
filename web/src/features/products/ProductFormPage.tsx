import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Archive, ArchiveRestore, ArrowLeft, Package, Plus, Trash2 } from 'lucide-react'
import type { Tables } from '@/types/database'
import { useAccess } from '@/auth/auth-context'
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader } from '@/components/ui/card'
import { Button, IconButton } from '@/components/ui/button'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { ConfirmDialog } from '@/components/ui/modal'
import { Table, TableWrap, Td, Th } from '@/components/ui/table'
import { useToast } from '@/components/ui/toast-context'
import { formatDateTime, formatRupiah } from '@/lib/format'
import { toUserMessage } from '@/lib/errors'
import { useDocumentTitle } from '@/lib/hooks'
import { useMasterList } from '@/features/master/crud'
import { sortedWithPaths } from '@/features/master/categories-tree'
import { ImagesPanel } from '@/features/products/ImagesPanel'
import {
  emptyFormValues,
  formValuesFromDetail,
  PRICE_FIELD,
  productEditSchema,
  productSchema,
  type ProductFormValues,
} from '@/features/products/product-form'
import {
  productsKey,
  useLocationOptions,
  usePriceHistory,
  useProductDetail,
  useSetProductStatus,
  useSupplierOptions,
  type ProductDetail,
} from '@/features/products/queries'
import { createProduct, updateProduct, type SavePermissions } from '@/features/products/save-product'
import { PRICE_CHANNELS } from '@/features/products/types'

type Unit = Tables<'units'>
type Category = Tables<'categories'>
type Brand = Tables<'brands'>
type Warehouse = Tables<'warehouses'>

interface Lookups {
  units: Unit[]
  categories: Category[]
  brands: Brand[]
  warehouses: Warehouse[]
}

/** Item aktif, ditambah item yang sedang dipakai produk meskipun sudah nonaktif. */
function activeOrCurrent<T extends { id: string; is_active: boolean }>(list: T[], currentId: string): T[] {
  return list.filter((i) => i.is_active || i.id === currentId)
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card className="p-5">
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-slate-600">{description}</p>}
      <div className="mt-4">{children}</div>
    </Card>
  )
}

export function ProductFormPage() {
  const { id } = useParams()
  const isEdit = id !== undefined
  useDocumentTitle(isEdit ? 'Ubah produk' : 'Produk baru')

  const detail = useProductDetail(id)
  const units = useMasterList<Unit>('units', 'code')
  const categories = useMasterList<Category>('categories', 'name')
  const brands = useMasterList<Brand>('brands', 'name')
  const warehouses = useMasterList<Warehouse>('warehouses', 'name')

  const lookupError = units.error ?? categories.error ?? brands.error ?? warehouses.error
  const loading =
    units.isPending || categories.isPending || brands.isPending || warehouses.isPending || (isEdit && detail.isPending)

  if (loading && !lookupError) return <LoadingBlock />
  if (lookupError) {
    return (
      <ErrorState
        error={lookupError}
        onRetry={() => {
          void units.refetch()
          void categories.refetch()
          void brands.refetch()
          void warehouses.refetch()
        }}
      />
    )
  }
  if (isEdit && detail.error) return <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
  if (isEdit && !detail.data) {
    return (
      <EmptyState
        icon={Package}
        title="Produk tidak ditemukan"
        description="Produk sudah dihapus atau Anda tidak berwenang melihatnya."
        action={
          <Link to="/produk" className="text-sm font-medium text-brand-700 underline">
            Kembali ke daftar produk
          </Link>
        }
      />
    )
  }

  return (
    <ProductFormBody
      // Dipasang ulang setelah data tersimpan dimuat ulang agar isian selalu cocok dengan database.
      key={isEdit ? `${id}:${detail.dataUpdatedAt}` : 'new'}
      detail={detail.data ?? null}
      lookups={{
        units: units.data ?? [],
        categories: categories.data ?? [],
        brands: brands.data ?? [],
        warehouses: warehouses.data ?? [],
      }}
    />
  )
}

function ProductFormBody({ detail, lookups }: { detail: ProductDetail | null; lookups: Lookups }) {
  const isEdit = detail !== null
  const { access, can } = useAccess()
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()
  const statusMutation = useSetProductStatus()
  const [archiving, setArchiving] = useState(false)

  const canUpdate = can('products.update')
  const canPrice = can('products.price_update')
  const canViewCost = can('inventory.view_cost')
  const canArchive = can('products.archive')
  const canSuppliers = can('suppliers.view')
  const lockBasic = isEdit && !canUpdate
  const readOnly = isEdit && !canUpdate && !canPrice
  const perms: SavePermissions = { canPrice, canCost: canPrice && canViewCost, canUpdate }

  const defaults = useMemo<ProductFormValues>(() => {
    if (detail) return formValuesFromDetail(detail)
    const pcs = lookups.units.find((u) => u.is_active && u.code.toUpperCase() === 'PCS')
    const firstUnit = pcs ?? lookups.units.find((u) => u.is_active)
    const defaultWarehouse = lookups.warehouses.find((w) => w.is_default && w.is_active)
    return emptyFormValues({ baseUnitId: firstUnit?.id ?? '', warehouseId: defaultWarehouse?.id ?? '' })
  }, [detail, lookups])

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<ProductFormValues>({ resolver: zodResolver(isEdit ? productEditSchema : productSchema), defaultValues: defaults })
  const alt = useFieldArray({ control, name: 'altUnits', keyName: 'key' })

  const warehouseId = useWatch({ control, name: 'warehouseId' })
  const categoryId = useWatch({ control, name: 'categoryId' })
  const brandId = useWatch({ control, name: 'brandId' })
  const supplierId = useWatch({ control, name: 'supplierId' })
  const locationId = useWatch({ control, name: 'locationId' })
  const baseUnitId = useWatch({ control, name: 'baseUnitId' })

  const suppliers = useSupplierOptions(canSuppliers)
  const locations = useLocationOptions(warehouseId)

  const categoryOptions = useMemo(
    () => sortedWithPaths(activeOrCurrent(lookups.categories, categoryId)),
    [lookups.categories, categoryId],
  )
  const unitOptions = lookups.units.filter((u) => u.is_active)
  const baseUnit = lookups.units.find((u) => u.id === baseUnitId)

  const save = useMutation({
    mutationFn: (values: ProductFormValues) =>
      detail ? updateProduct(access.companyId, detail, values, perms) : createProduct(access.companyId, values, perms),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: productsKey })
      if (result.warnings.length > 0) {
        toast.error('Produk tersimpan, tetapi ada yang belum', result.warnings.join(' • '))
      } else {
        toast.success(isEdit ? 'Perubahan tersimpan' : 'Produk ditambahkan')
      }
      if (!isEdit) navigate(`/produk/${result.id}`, { replace: true })
    },
    onError: (e) => toast.error('Gagal menyimpan produk', toUserMessage(e)),
  })

  const archived = detail?.product.status === 'archived'

  async function changeStatus(reason: string) {
    if (!detail) return
    try {
      await statusMutation.mutateAsync({
        id: detail.product.id,
        status: archived ? 'active' : 'archived',
        reason: reason || undefined,
      })
      toast.success(archived ? 'Produk diaktifkan kembali' : 'Produk diarsipkan')
      setArchiving(false)
    } catch (e) {
      toast.error('Gagal mengubah status', toUserMessage(e))
    }
  }

  const err = (m: { message?: string } | undefined) => m?.message

  return (
    <div className="mx-auto max-w-6xl">
      <Link to="/produk" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden /> Daftar produk
      </Link>
      <PageHeader
        title={isEdit ? detail.product.name : 'Produk baru'}
        description={isEdit ? `SKU ${detail.product.sku}` : 'Isi data barang. Stok awal dicatat lewat saldo awal, bukan dari sini.'}
        actions={
          <>
            {archived && <Badge tone="amber">Diarsipkan</Badge>}
            {isEdit && canArchive && (
              <Button
                variant="secondary"
                onClick={() => (archived ? void changeStatus('') : setArchiving(true))}
                loading={statusMutation.isPending && !archiving}
              >
                {archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
                {archived ? 'Aktifkan kembali' : 'Arsipkan'}
              </Button>
            )}
          </>
        }
      />

      {readOnly && <Notice tone="info">Anda hanya dapat melihat produk ini.</Notice>}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <form
          className="space-y-5"
          noValidate
          onSubmit={handleSubmit((v) => save.mutate(v))}
          aria-label="Formulir produk"
        >
          <Section title="Informasi dasar">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="SKU"
                htmlFor="pf-sku"
                required={isEdit}
                error={err(errors.sku)}
                hint={isEdit ? 'Kode unik barang; disimpan huruf besar.' : 'Kosongkan untuk SKU otomatis (SKU-000001, dst.).'}
              >
                <Input
                  id="pf-sku"
                  invalid={!!errors.sku}
                  disabled={lockBasic}
                  autoComplete="off"
                  placeholder={isEdit ? undefined : 'Otomatis'}
                  {...register('sku')}
                />
              </Field>
              <Field label="Barcode" htmlFor="pf-barcode" error={err(errors.barcode)}>
                <Input id="pf-barcode" invalid={!!errors.barcode} disabled={lockBasic} autoComplete="off" {...register('barcode')} />
              </Field>
              <Field label="Nama barang" htmlFor="pf-name" required error={err(errors.name)} className="sm:col-span-2">
                <Input id="pf-name" invalid={!!errors.name} disabled={lockBasic} {...register('name')} />
              </Field>
              <Field label="Deskripsi" htmlFor="pf-desc" error={err(errors.description)} className="sm:col-span-2">
                <Textarea id="pf-desc" invalid={!!errors.description} disabled={lockBasic} {...register('description')} />
              </Field>
              <Field label="Kategori" htmlFor="pf-category" error={err(errors.categoryId)}>
                <Select id="pf-category" disabled={lockBasic} {...register('categoryId')}>
                  <option value="">— Tanpa kategori —</option>
                  {categoryOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.path}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Merek" htmlFor="pf-brand" error={err(errors.brandId)}>
                <Select id="pf-brand" disabled={lockBasic} {...register('brandId')}>
                  <option value="">— Tanpa merek —</option>
                  {activeOrCurrent(lookups.brands, brandId).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </Section>

          <Section title="Satuan dan stok" description="Stok selalu dihitung dalam satuan dasar.">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field
                label="Satuan dasar"
                htmlFor="pf-unit"
                required
                error={err(errors.baseUnitId)}
                hint={isEdit ? 'Tidak dapat diubah setelah produk dibuat.' : undefined}
                className="sm:col-span-1"
              >
                <Select id="pf-unit" invalid={!!errors.baseUnitId} disabled={isEdit} {...register('baseUnitId')}>
                  <option value="">— Pilih satuan —</option>
                  {(isEdit ? lookups.units : unitOptions).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.code} — {u.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Stok minimum" htmlFor="pf-min" error={err(errors.minStock)} hint="Batas peringatan stok menipis.">
                <Input id="pf-min" inputMode="decimal" invalid={!!errors.minStock} disabled={lockBasic} {...register('minStock')} />
              </Field>
              <Field label="Stok maksimum" htmlFor="pf-max" error={err(errors.maxStock)}>
                <Input id="pf-max" inputMode="decimal" invalid={!!errors.maxStock} disabled={lockBasic} {...register('maxStock')} />
              </Field>
            </div>

            <div className="mt-6">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-slate-800">Satuan alternatif</h3>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={lockBasic}
                  onClick={() => alt.append({ rowId: '', unitId: '', factor: '', barcode: '' })}
                >
                  <Plus className="size-4" /> Tambah
                </Button>
              </div>
              {alt.fields.length === 0 ? (
                <p className="text-sm text-slate-500">Belum ada. Contoh: 1 DUS = 12 {baseUnit?.code ?? 'satuan dasar'}.</p>
              ) : (
                <ul className="space-y-3">
                  {alt.fields.map((f, i) => (
                    <li key={f.key} className="grid items-start gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
                      <Field label="Satuan" htmlFor={`pf-alt-${i}-unit`} error={err(errors.altUnits?.[i]?.unitId)}>
                        <Select
                          id={`pf-alt-${i}-unit`}
                          invalid={!!errors.altUnits?.[i]?.unitId}
                          disabled={lockBasic}
                          {...register(`altUnits.${i}.unitId`)}
                        >
                          <option value="">— Pilih —</option>
                          {activeOrCurrent(lookups.units, f.unitId)
                            .filter((u) => u.id !== baseUnitId)
                            .map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.code} — {u.name}
                              </option>
                            ))}
                        </Select>
                      </Field>
                      <Field
                        label={`Isi (dalam ${baseUnit?.code ?? 'satuan dasar'})`}
                        htmlFor={`pf-alt-${i}-factor`}
                        error={err(errors.altUnits?.[i]?.factor)}
                      >
                        <Input
                          id={`pf-alt-${i}-factor`}
                          inputMode="decimal"
                          invalid={!!errors.altUnits?.[i]?.factor}
                          disabled={lockBasic}
                          {...register(`altUnits.${i}.factor`)}
                        />
                      </Field>
                      <Field label="Barcode" htmlFor={`pf-alt-${i}-barcode`} error={err(errors.altUnits?.[i]?.barcode)}>
                        <Input
                          id={`pf-alt-${i}-barcode`}
                          invalid={!!errors.altUnits?.[i]?.barcode}
                          disabled={lockBasic}
                          {...register(`altUnits.${i}.barcode`)}
                        />
                      </Field>
                      <div className="pt-6">
                        <IconButton label={`Hapus satuan alternatif ${i + 1}`} tone="danger" disabled={lockBasic} onClick={() => alt.remove(i)}>
                          <Trash2 className="size-4" />
                        </IconButton>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Section>

          <Section title="Gudang dan pemasok" description="Nilai bawaan untuk penerimaan dan penyimpanan barang.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Gudang bawaan" htmlFor="pf-wh" error={err(errors.warehouseId)}>
                <Select
                  id="pf-wh"
                  disabled={lockBasic}
                  {...register('warehouseId', { onChange: () => setValue('locationId', '') })}
                >
                  <option value="">— Belum ditentukan —</option>
                  {activeOrCurrent(lookups.warehouses, warehouseId).map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} — {w.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Lokasi rak bawaan" htmlFor="pf-loc" error={err(errors.locationId)}>
                <Select id="pf-loc" invalid={!!errors.locationId} disabled={lockBasic || warehouseId === ''} {...register('locationId')}>
                  <option value="">— Belum ditentukan —</option>
                  {locationId !== '' && !locations.data?.some((l) => l.id === locationId) && (
                    <option value={locationId}>Lokasi tersimpan</option>
                  )}
                  {(locations.data ?? []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.code}
                      {l.name ? ` — ${l.name}` : ''}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Pemasok utama"
                htmlFor="pf-supplier"
                error={err(errors.supplierId)}
                hint={canSuppliers ? undefined : 'Anda tidak berwenang melihat daftar pemasok.'}
                className="sm:col-span-2"
              >
                <Select id="pf-supplier" disabled={lockBasic || !canSuppliers} {...register('supplierId')}>
                  <option value="">— Belum ditentukan —</option>
                  {supplierId !== '' && !suppliers.data?.some((s) => s.id === supplierId) && (
                    <option value={supplierId}>Pemasok tersimpan</option>
                  )}
                  {(suppliers.data ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </Section>

          <Section
            title="Harga"
            description={
              canPrice
                ? 'Kosongkan kolom untuk membiarkan harga tidak berubah.'
                : 'Anda tidak berwenang mengubah harga.'
            }
          >
            <div className="grid gap-4 sm:grid-cols-2">
              {PRICE_CHANNELS.map(({ key, label }) => (
                <Field key={key} label={`${label} (Rp)`} htmlFor={`pf-${key}`} error={err(errors[PRICE_FIELD[key]])}>
                  <Input
                    id={`pf-${key}`}
                    inputMode="decimal"
                    invalid={!!errors[PRICE_FIELD[key]]}
                    disabled={!canPrice}
                    {...register(PRICE_FIELD[key])}
                  />
                </Field>
              ))}
              {canViewCost && (
                <Field label="Harga modal (Rp)" htmlFor="pf-cost" error={err(errors.cost)}>
                  <Input id="pf-cost" inputMode="decimal" invalid={!!errors.cost} disabled={!perms.canCost} {...register('cost')} />
                </Field>
              )}
              {isEdit && canPrice && (
                <Field
                  label="Alasan perubahan harga"
                  htmlFor="pf-reason"
                  error={err(errors.priceReason)}
                  hint="Opsional; dicatat pada riwayat harga."
                  className="sm:col-span-2"
                >
                  <Input id="pf-reason" invalid={!!errors.priceReason} {...register('priceReason')} />
                </Field>
              )}
            </div>
          </Section>

          {!readOnly && (
            <div className="sticky bottom-0 -mx-1 flex justify-end gap-2 border-t border-slate-200 bg-slate-50/95 px-1 py-3 backdrop-blur">
              <Button variant="secondary" onClick={() => navigate('/produk')} disabled={save.isPending}>
                Batal
              </Button>
              <Button type="submit" loading={save.isPending}>
                {isEdit ? 'Simpan perubahan' : 'Simpan produk'}
              </Button>
            </div>
          )}
        </form>

        {detail && (
          <aside className="space-y-5">
            <ImagesPanel productId={detail.product.id} images={detail.images} canEdit={canUpdate} />
            <PriceHistory productId={detail.product.id} />
          </aside>
        )}
      </div>

      <ConfirmDialog
        open={archiving}
        onClose={() => setArchiving(false)}
        onConfirm={(reason) => void changeStatus(reason)}
        title="Arsipkan produk?"
        description="Produk tidak muncul lagi di daftar aktif, tetapi riwayat stok dan transaksinya tetap utuh. Dapat diaktifkan kembali."
        confirmLabel="Arsipkan"
        busy={statusMutation.isPending}
        reasonLabel="Alasan"
        reasonRequired
      />
    </div>
  )
}

const PRICE_TYPE_LABEL: Record<string, string> = {
  offline: 'Harga toko',
  shopee: 'Harga Shopee',
  tokopedia: 'Harga Tokopedia',
  cost: 'Harga modal',
}

function PriceHistory({ productId }: { productId: string }) {
  const history = usePriceHistory(productId)
  return (
    <Card className="p-5">
      <h2 className="text-base font-semibold text-slate-900">Riwayat harga</h2>
      <div className="mt-3">
        {history.isPending ? (
          <LoadingBlock />
        ) : history.error ? (
          <ErrorState error={history.error} onRetry={() => void history.refetch()} />
        ) : history.data.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada perubahan harga.</p>
        ) : (
          <TableWrap>
            <Table>
              <thead>
                <tr>
                  <Th>Waktu</Th>
                  <Th>Jenis</Th>
                  <Th className="text-right">Lama → Baru</Th>
                </tr>
              </thead>
              <tbody>
                {history.data.map((h) => (
                  <tr key={h.id}>
                    <Td className="whitespace-nowrap text-xs">{formatDateTime(h.changed_at)}</Td>
                    <Td className="text-xs">
                      {PRICE_TYPE_LABEL[h.price_type] ?? h.price_type}
                      {h.reason && <span className="block text-slate-500">{h.reason}</span>}
                    </Td>
                    <Td className="text-right text-xs whitespace-nowrap">
                      {h.old_price === null ? '—' : formatRupiah(Number(h.old_price))} → {formatRupiah(Number(h.new_price))}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        )}
      </div>
    </Card>
  )
}
