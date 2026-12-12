import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Tags } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import type { Tables } from '@/types/database'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/form'
import { Modal } from '@/components/ui/modal'
import { Notice } from '@/components/ui/card'
import { Table, TableWrap, Td, Th } from '@/components/ui/table'
import { toUserMessage } from '@/lib/errors'
import { useDeleteMaster, useMasterList, useSaveMaster, useToggleActive, useMasterToasts } from '@/features/master/crud'
import { ActiveBadge, MasterFrame, RowActions } from '@/features/master/shared'

type Brand = Tables<'brands'>

const schema = z.object({
  name: z.string().trim().min(1, 'Nama merek wajib diisi').max(80, 'Maksimal 80 karakter'),
})
type Values = z.infer<typeof schema>

function BrandForm({ brand, onClose }: { brand: Brand | null; onClose: () => void }) {
  const save = useSaveMaster('brands')
  const t = useMasterToasts()
  const [error, setError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: brand?.name ?? '' } })

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit(async (v) => {
        setError(null)
        try {
          await save.mutateAsync({ id: brand?.id, values: { name: v.name } })
          t.ok(brand ? 'Merek diperbarui' : 'Merek ditambahkan')
          onClose()
        } catch (e) {
          setError(toUserMessage(e))
        }
      })}
    >
      {error && <Notice tone="error">{error}</Notice>}
      <Field label="Nama merek" htmlFor="brand-name" error={errors.name?.message} required>
        <Input id="brand-name" autoFocus invalid={Boolean(errors.name)} {...register('name')} />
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

export function BrandsPage() {
  const { can } = useAccess()
  const canManage = can('master.manage')
  const list = useMasterList<Brand>('brands', 'name')
  const del = useDeleteMaster('brands')
  const toggle = useToggleActive('brands')
  const t = useMasterToasts()
  const [editing, setEditing] = useState<Brand | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Brand | null>(null)

  return (
    <MasterFrame<Brand>
      title="Merek"
      description="Merek produk yang Anda jual."
      icon={Tags}
      singular="merek"
      canManage={canManage}
      isPending={list.isPending}
      error={list.error}
      onRetry={() => void list.refetch()}
      rows={list.data}
      searchText={(b) => b.name}
      onCreate={() => setEditing('new')}
      deleting={deleting}
      deleteLabel={(b) => b.name}
      deleteBusy={del.isPending}
      onCancelDelete={() => setDeleting(null)}
      onConfirmDelete={async (b) => {
        try {
          await del.mutateAsync(b.id)
          t.ok('Merek dihapus')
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
                <Th>Nama</Th>
                <Th>Status</Th>
                {canManage && <Th className="text-right">Aksi</Th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.id}>
                  <Td className="font-medium">{b.name}</Td>
                  <Td>
                    <ActiveBadge active={b.is_active} />
                  </Td>
                  {canManage && (
                    <Td>
                      <RowActions
                        name={b.name}
                        active={b.is_active}
                        canManage={canManage}
                        busy={toggle.isPending}
                        onEdit={() => setEditing(b)}
                        onToggle={() =>
                          void toggle
                            .mutateAsync(b)
                            .then(() => t.ok(b.is_active ? 'Merek dinonaktifkan' : 'Merek diaktifkan'))
                            .catch((e) => t.fail('Gagal mengubah status', e))
                        }
                        onDelete={() => setDeleting(b)}
                      />
                    </Td>
                  )}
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
        title={editing && editing !== 'new' ? 'Ubah merek' : 'Tambah merek'}
        size="sm"
      >
        <BrandForm brand={editing && editing !== 'new' ? editing : null} onClose={() => setEditing(null)} />
      </Modal>
    </MasterFrame>
  )
}
