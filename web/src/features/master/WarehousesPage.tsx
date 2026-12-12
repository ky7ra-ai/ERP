import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { MapPin, Warehouse as WarehouseIcon } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import { supabase } from '@/lib/supabase'
import { unwrapAs } from '@/lib/db'
import type { Tables } from '@/types/database'
import { Button, IconButton } from '@/components/ui/button'
import { Field, Input, Textarea } from '@/components/ui/form'
import { Modal } from '@/components/ui/modal'
import { Badge, ErrorState, LoadingBlock, Notice } from '@/components/ui/card'
import { Table, TableWrap, Td, Th } from '@/components/ui/table'
import { toUserMessage } from '@/lib/errors'
import { emptyToNull } from '@/lib/parse'
import {
  masterKey,
  useDeleteMaster,
  useMasterList,
  useMasterToasts,
  useSaveMaster,
  useToggleActive,
} from '@/features/master/crud'
import { ActiveBadge, MasterFrame, RowActions } from '@/features/master/shared'

type Warehouse = Tables<'warehouses'>
type Location = Tables<'warehouse_locations'>

const whSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{1,20}$/, 'Kode 1–20 karakter: huruf besar, angka, garis bawah, strip'),
  name: z.string().trim().min(1, 'Nama wajib diisi').max(80, 'Maksimal 80 karakter'),
  address: z.string().trim().max(300, 'Maksimal 300 karakter'),
})
type WhValues = z.infer<typeof whSchema>

function WarehouseForm({ warehouse, onClose }: { warehouse: Warehouse | null; onClose: () => void }) {
  const save = useSaveMaster('warehouses')
  const t = useMasterToasts()
  const [error, setError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<WhValues>({
    resolver: zodResolver(whSchema),
    defaultValues: { code: warehouse?.code ?? '', name: warehouse?.name ?? '', address: warehouse?.address ?? '' },
  })

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit(async (v) => {
        setError(null)
        try {
          await save.mutateAsync({
            id: warehouse?.id,
            values: warehouse
              ? { name: v.name, address: emptyToNull(v.address) }
              : { code: v.code, name: v.name, address: emptyToNull(v.address) },
          })
          t.ok(warehouse ? 'Gudang diperbarui' : 'Gudang ditambahkan')
          onClose()
        } catch (e) {
          setError(toUserMessage(e))
        }
      })}
    >
      {error && <Notice tone="error">{error}</Notice>}
      <Field
        label="Kode"
        htmlFor="wh-code"
        error={errors.code?.message}
        hint={warehouse ? 'Kode tidak dapat diubah.' : 'Contoh: GD-UTAMA, GD-02'}
        required
      >
        <Input id="wh-code" autoFocus={!warehouse} readOnly={Boolean(warehouse)} invalid={Boolean(errors.code)} {...register('code')} />
      </Field>
      <Field label="Nama gudang" htmlFor="wh-name" error={errors.name?.message} required>
        <Input id="wh-name" autoFocus={Boolean(warehouse)} invalid={Boolean(errors.name)} {...register('name')} />
      </Field>
      <Field label="Alamat" htmlFor="wh-address" error={errors.address?.message}>
        <Textarea id="wh-address" invalid={Boolean(errors.address)} {...register('address')} />
      </Field>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
          Batal
        </Button>
        <Button type="submit" loading={save.isPending}>
          Simpan
        </Button>
      </div>
    </form>
  )
}

const locSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9._-]{1,30}$/, 'Kode 1–30 karakter: huruf besar, angka, titik, strip'),
  name: z.string().trim().max(80, 'Maksimal 80 karakter'),
})
type LocValues = z.infer<typeof locSchema>

function LocationsPanel({ warehouse, canManage }: { warehouse: Warehouse; canManage: boolean }) {
  const t = useMasterToasts()
  const save = useSaveMaster('warehouse_locations')
  const del = useDeleteMaster('warehouse_locations')
  const toggle = useToggleActive('warehouse_locations')
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<LocValues>({ resolver: zodResolver(locSchema), defaultValues: { code: '', name: '' } })

  const q = useQuery({
    queryKey: [...masterKey('warehouse_locations'), warehouse.id],
    queryFn: async () =>
      unwrapAs<Location[]>(
        await supabase.from('warehouse_locations').select('*').eq('warehouse_id', warehouse.id).order('code'),
      ),
  })

  return (
    <div className="space-y-4">
      {canManage && (
        <form
          noValidate
          className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-start"
          onSubmit={handleSubmit(async (v) => {
            setFormError(null)
            try {
              await save.mutateAsync({
                values: { warehouse_id: warehouse.id, code: v.code, name: emptyToNull(v.name) },
              })
              reset()
              t.ok('Lokasi ditambahkan')
            } catch (e) {
              setFormError(toUserMessage(e))
            }
          })}
        >
          <Field label="Kode lokasi" htmlFor="loc-code" error={errors.code?.message}>
            <Input id="loc-code" placeholder="A-01-02" invalid={Boolean(errors.code)} {...register('code')} />
          </Field>
          <Field label="Keterangan" htmlFor="loc-name" error={errors.name?.message}>
            <Input id="loc-name" placeholder="Rak A baris 1" invalid={Boolean(errors.name)} {...register('name')} />
          </Field>
          <Button type="submit" className="sm:mt-6.5" loading={save.isPending}>
            Tambah
          </Button>
        </form>
      )}
      {formError && <Notice tone="error">{formError}</Notice>}

      {q.isPending ? (
        <LoadingBlock />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">Belum ada lokasi rak di gudang ini.</p>
      ) : (
        <TableWrap className="rounded-lg border border-slate-200">
          <Table>
            <thead>
              <tr>
                <Th>Kode</Th>
                <Th>Keterangan</Th>
                <Th>Status</Th>
                {canManage && <Th className="text-right">Aksi</Th>}
              </tr>
            </thead>
            <tbody>
              {q.data.map((l) => (
                <tr key={l.id}>
                  <Td className="font-mono text-xs font-semibold">{l.code}</Td>
                  <Td>{l.name ?? '—'}</Td>
                  <Td>
                    <ActiveBadge active={l.is_active} />
                  </Td>
                  {canManage && (
                    <Td>
                      <div className="flex justify-end gap-0.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            void toggle
                              .mutateAsync(l)
                              .then(() => t.ok(l.is_active ? 'Lokasi dinonaktifkan' : 'Lokasi diaktifkan'))
                              .catch((e) => t.fail('Gagal mengubah status', e))
                          }
                          disabled={toggle.isPending}
                        >
                          {l.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-600 hover:bg-red-50"
                          disabled={del.isPending}
                          onClick={() =>
                            void del
                              .mutateAsync(l.id)
                              .then(() => t.ok('Lokasi dihapus'))
                              .catch((e) => t.fail('Gagal menghapus lokasi', e))
                          }
                        >
                          Hapus
                        </Button>
                      </div>
                    </Td>
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
      )}
    </div>
  )
}

export function WarehousesPage() {
  const { can } = useAccess()
  const canManage = can('master.manage')
  const list = useMasterList<Warehouse>('warehouses', 'code')
  const del = useDeleteMaster('warehouses')
  const toggle = useToggleActive('warehouses')
  const t = useMasterToasts()
  const [editing, setEditing] = useState<Warehouse | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Warehouse | null>(null)
  const [locationsOf, setLocationsOf] = useState<Warehouse | null>(null)

  return (
    <MasterFrame<Warehouse>
      title="Gudang"
      description="Lokasi penyimpanan stok. Satu gudang berstatus bawaan dan dipakai sebagai default produk baru."
      icon={WarehouseIcon}
      singular="gudang"
      canManage={canManage}
      isPending={list.isPending}
      error={list.error}
      onRetry={() => void list.refetch()}
      rows={list.data}
      searchText={(w) => `${w.code} ${w.name} ${w.address ?? ''}`}
      onCreate={() => setEditing('new')}
      deleting={deleting}
      deleteLabel={(w) => `${w.code} — ${w.name}`}
      deleteBusy={del.isPending}
      onCancelDelete={() => setDeleting(null)}
      onConfirmDelete={async (w) => {
        try {
          await del.mutateAsync(w.id)
          t.ok('Gudang dihapus')
        } catch (e) {
          t.fail('Gagal menghapus', e)
        } finally {
          setDeleting(null)
        }
      }}
      renderTable={(rows) => (
        <TableWrap>
          <Table>
            <thead>
              <tr>
                <Th>Kode</Th>
                <Th>Nama</Th>
                <Th>Alamat</Th>
                <Th>Status</Th>
                <Th className="text-right">Aksi</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((w) => (
                <tr key={w.id}>
                  <Td className="font-mono text-xs font-semibold">{w.code}</Td>
                  <Td>
                    <span className="font-medium">{w.name}</span>
                    {w.is_default && (
                      <Badge tone="blue" className="ml-2">
                        Bawaan
                      </Badge>
                    )}
                  </Td>
                  <Td className="max-w-xs truncate text-slate-600">{w.address ?? '—'}</Td>
                  <Td>
                    <ActiveBadge active={w.is_active} />
                  </Td>
                  <Td>
                    <div className="flex items-center justify-end gap-0.5">
                      <IconButton label={`Lokasi rak ${w.code}`} onClick={() => setLocationsOf(w)}>
                        <MapPin className="size-4" />
                      </IconButton>
                      <RowActions
                        name={w.code}
                        active={w.is_active}
                        canManage={canManage}
                        busy={toggle.isPending}
                        onEdit={() => setEditing(w)}
                        onToggle={() =>
                          void toggle
                            .mutateAsync(w)
                            .then(() => t.ok(w.is_active ? 'Gudang dinonaktifkan' : 'Gudang diaktifkan'))
                            .catch((e) => t.fail('Gagal mengubah status', e))
                        }
                        // Gudang bawaan tidak boleh dihapus.
                        onDelete={w.is_default ? undefined : () => setDeleting(w)}
                      />
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
      )}
    >
      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing && editing !== 'new' ? 'Ubah gudang' : 'Tambah gudang'}
        size="sm"
      >
        <WarehouseForm warehouse={editing && editing !== 'new' ? editing : null} onClose={() => setEditing(null)} />
      </Modal>
      <Modal
        open={locationsOf !== null}
        onClose={() => setLocationsOf(null)}
        title={locationsOf ? `Lokasi rak — ${locationsOf.name}` : 'Lokasi rak'}
        description="Posisi rak/bin di dalam gudang ini."
        size="lg"
      >
        {locationsOf && <LocationsPanel warehouse={locationsOf} canManage={canManage} />}
      </Modal>
    </MasterFrame>
  )
}
