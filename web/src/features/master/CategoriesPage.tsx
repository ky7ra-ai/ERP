import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { FolderTree } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import type { Tables } from '@/types/database'
import { Button } from '@/components/ui/button'
import { Field, Input, Select } from '@/components/ui/form'
import { Modal } from '@/components/ui/modal'
import { Notice } from '@/components/ui/card'
import { Table, TableWrap, Td, Th } from '@/components/ui/table'
import { toUserMessage } from '@/lib/errors'
import { useDeleteMaster, useMasterList, useSaveMaster, useToggleActive, useMasterToasts } from '@/features/master/crud'
import { ActiveBadge, MasterFrame, RowActions } from '@/features/master/shared'
import { descendantIds, sortedWithPaths } from '@/features/master/categories-tree'

type Category = Tables<'categories'>
type CategoryRow = Category & { path: string }

const schema = z.object({
  name: z.string().trim().min(1, 'Nama kategori wajib diisi').max(80, 'Maksimal 80 karakter'),
  parentId: z.string(),
})
type Values = z.infer<typeof schema>

function CategoryForm({
  category,
  all,
  onClose,
}: {
  category: Category | null
  all: CategoryRow[]
  onClose: () => void
}) {
  const save = useSaveMaster('categories')
  const t = useMasterToasts()
  const [error, setError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: category?.name ?? '', parentId: category?.parent_id ?? '' },
  })

  // Induk tidak boleh diri sendiri atau turunannya (database juga menolak siklus).
  const blocked = category ? descendantIds(category.id, all) : new Set<string>()
  const parentOptions = all.filter((c) => !blocked.has(c.id))

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit(async (v) => {
        setError(null)
        try {
          await save.mutateAsync({
            id: category?.id,
            values: { name: v.name, parent_id: v.parentId === '' ? null : v.parentId },
          })
          t.ok(category ? 'Kategori diperbarui' : 'Kategori ditambahkan')
          onClose()
        } catch (e) {
          setError(toUserMessage(e))
        }
      })}
    >
      {error && <Notice tone="error">{error}</Notice>}
      <Field label="Nama kategori" htmlFor="cat-name" error={errors.name?.message} required>
        <Input id="cat-name" autoFocus invalid={Boolean(errors.name)} {...register('name')} />
      </Field>
      <Field label="Induk kategori" htmlFor="cat-parent" hint="Kosongkan bila ini kategori utama.">
        <Select id="cat-parent" {...register('parentId')}>
          <option value="">— Tanpa induk —</option>
          {parentOptions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.path}
            </option>
          ))}
        </Select>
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

export function CategoriesPage() {
  const { can } = useAccess()
  const canManage = can('master.manage')
  const list = useMasterList<Category>('categories', 'name')
  const del = useDeleteMaster('categories')
  const toggle = useToggleActive('categories')
  const t = useMasterToasts()
  const [editing, setEditing] = useState<Category | 'new' | null>(null)
  const [deleting, setDeleting] = useState<CategoryRow | null>(null)

  const rows = useMemo(() => (list.data ? sortedWithPaths(list.data) : undefined), [list.data])

  return (
    <MasterFrame<CategoryRow>
      title="Kategori"
      description="Kelompok produk berjenjang, misalnya Elektronik › Kabel › USB."
      icon={FolderTree}
      singular="kategori"
      canManage={canManage}
      isPending={list.isPending}
      error={list.error}
      onRetry={() => void list.refetch()}
      rows={rows}
      searchText={(c) => c.path}
      onCreate={() => setEditing('new')}
      deleting={deleting}
      deleteLabel={(c) => c.path}
      deleteBusy={del.isPending}
      onCancelDelete={() => setDeleting(null)}
      onConfirmDelete={async (c) => {
        try {
          await del.mutateAsync(c.id)
          t.ok('Kategori dihapus')
        } catch (e) {
          t.fail('Gagal menghapus', e)
        } finally {
          setDeleting(null)
        }
      }}
      renderTable={(items) => (
        <TableWrap>
          <Table>
            <thead>
              <tr>
                <Th>Kategori</Th>
                <Th>Status</Th>
                {canManage && <Th className="text-right">Aksi</Th>}
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <Td>
                    <span className="font-medium">{c.name}</span>
                    {c.parent_id && <span className="ml-2 text-xs text-slate-500">{c.path}</span>}
                  </Td>
                  <Td>
                    <ActiveBadge active={c.is_active} />
                  </Td>
                  {canManage && (
                    <Td>
                      <RowActions
                        name={c.name}
                        active={c.is_active}
                        canManage={canManage}
                        busy={toggle.isPending}
                        onEdit={() => setEditing(c)}
                        onToggle={() =>
                          void toggle
                            .mutateAsync(c)
                            .then(() => t.ok(c.is_active ? 'Kategori dinonaktifkan' : 'Kategori diaktifkan'))
                            .catch((e) => t.fail('Gagal mengubah status', e))
                        }
                        onDelete={() => setDeleting(c)}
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
        title={editing && editing !== 'new' ? 'Ubah kategori' : 'Tambah kategori'}
        size="sm"
      >
        <CategoryForm
          category={editing && editing !== 'new' ? editing : null}
          all={rows ?? []}
          onClose={() => setEditing(null)}
        />
      </Modal>
    </MasterFrame>
  )
}
