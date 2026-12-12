import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Ruler } from 'lucide-react'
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

type Unit = Tables<'units'>

const schema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9._-]{1,20}$/, 'Kode 1–20 karakter: huruf besar, angka, titik, garis'),
  name: z.string().trim().min(1, 'Nama wajib diisi').max(60, 'Maksimal 60 karakter'),
})
type Values = z.infer<typeof schema>

function UnitForm({ unit, onClose }: { unit: Unit | null; onClose: () => void }) {
  const save = useSaveMaster('units')
  const t = useMasterToasts()
  const [error, setError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { code: unit?.code ?? '', name: unit?.name ?? '' },
  })

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit(async (v) => {
        setError(null)
        try {
          // Kode tidak diubah pada satuan yang sudah ada (dipakai riwayat stok & impor).
          await save.mutateAsync({ id: unit?.id, values: unit ? { name: v.name } : { code: v.code, name: v.name } })
          t.ok(unit ? 'Satuan diperbarui' : 'Satuan ditambahkan')
          onClose()
        } catch (e) {
          setError(toUserMessage(e))
        }
      })}
    >
      {error && <Notice tone="error">{error}</Notice>}
      <Field
        label="Kode"
        htmlFor="unit-code"
        error={errors.code?.message}
        hint={unit ? 'Kode tidak dapat diubah.' : 'Contoh: PCS, BOX, KG'}
        required
      >
        <Input id="unit-code" autoFocus={!unit} readOnly={Boolean(unit)} invalid={Boolean(errors.code)} {...register('code')} />
      </Field>
      <Field label="Nama" htmlFor="unit-name" error={errors.name?.message} required>
        <Input id="unit-name" autoFocus={Boolean(unit)} invalid={Boolean(errors.name)} {...register('name')} />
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

export function UnitsPage() {
  const { can } = useAccess()
  const canManage = can('master.manage')
  const list = useMasterList<Unit>('units', 'code')
  const del = useDeleteMaster('units')
  const toggle = useToggleActive('units')
  const t = useMasterToasts()
  const [editing, setEditing] = useState<Unit | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Unit | null>(null)

  return (
    <MasterFrame<Unit>
      title="Satuan"
      description="Satuan dasar dan alternatif untuk produk (PCS, BOX, DUS, …)."
      icon={Ruler}
      singular="satuan"
      canManage={canManage}
      isPending={list.isPending}
      error={list.error}
      onRetry={() => void list.refetch()}
      rows={list.data}
      searchText={(u) => `${u.code} ${u.name}`}
      onCreate={() => setEditing('new')}
      deleting={deleting}
      deleteLabel={(u) => `${u.code} — ${u.name}`}
      deleteBusy={del.isPending}
      onCancelDelete={() => setDeleting(null)}
      onConfirmDelete={async (u) => {
        try {
          await del.mutateAsync(u.id)
          t.ok('Satuan dihapus')
          setDeleting(null)
        } catch (e) {
          t.fail('Gagal menghapus', e)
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
                <Th>Status</Th>
                {canManage && <Th className="text-right">Aksi</Th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id}>
                  <Td className="font-mono text-xs font-semibold">{u.code}</Td>
                  <Td>{u.name}</Td>
                  <Td>
                    <ActiveBadge active={u.is_active} />
                  </Td>
                  {canManage && (
                    <Td>
                      <RowActions
                        name={u.code}
                        active={u.is_active}
                        canManage={canManage}
                        busy={toggle.isPending}
                        onEdit={() => setEditing(u)}
                        onToggle={() =>
                          void toggle
                            .mutateAsync(u)
                            .then(() => t.ok(u.is_active ? 'Satuan dinonaktifkan' : 'Satuan diaktifkan'))
                            .catch((e) => t.fail('Gagal mengubah status', e))
                        }
                        onDelete={() => setDeleting(u)}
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
        title={editing && editing !== 'new' ? 'Ubah satuan' : 'Tambah satuan'}
        size="sm"
      >
        <UnitForm unit={editing && editing !== 'new' ? editing : null} onClose={() => setEditing(null)} />
      </Modal>
    </MasterFrame>
  )
}
