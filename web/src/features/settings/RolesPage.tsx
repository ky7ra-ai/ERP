import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/cn'
import { moduleLabel } from '@/lib/permissions'
import { emptyToNull } from '@/lib/parse'
import { toUserMessage } from '@/lib/errors'
import { useDocumentTitle } from '@/lib/hooks'
import { Button } from '@/components/ui/button'
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader } from '@/components/ui/card'
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form'
import { ConfirmDialog, Modal } from '@/components/ui/modal'
import { useToast } from '@/components/ui/toast-context'
import {
  diffIds,
  groupByModule,
  permissionsKey,
  rolesKey,
  usePermissionCatalog,
  useRolePermissionIds,
  useRoles,
  type PermissionRow,
  type Role,
} from '@/features/settings/queries'

const roleSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_]{1,29}$/, 'Kode 2–30 karakter: huruf besar, angka, garis bawah; diawali huruf'),
  name: z.string().trim().min(1, 'Nama role wajib diisi').max(60, 'Maksimal 60 karakter'),
  description: z.string().trim().max(300, 'Maksimal 300 karakter'),
})
type RoleValues = z.infer<typeof roleSchema>

function RoleFormModal({ role, onClose, onSaved }: { role: Role | null; onClose: () => void; onSaved: (id: string) => void }) {
  const { access } = useAccess()
  const queryClient = useQueryClient()
  const toast = useToast()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RoleValues>({
    resolver: zodResolver(roleSchema),
    defaultValues: { code: role?.code ?? '', name: role?.name ?? '', description: role?.description ?? '' },
  })

  const save = useMutation({
    mutationFn: async (v: RoleValues): Promise<string> => {
      if (role) {
        const { data, error } = await supabase
          .from('roles')
          .update({ name: v.name, description: emptyToNull(v.description) })
          .eq('id', role.id)
          .select('id')
        if (error) throw error
        if (data.length === 0) throw new Error('Role tidak ditemukan atau Anda tidak berwenang mengubahnya.')
        return role.id
      }
      const { data, error } = await supabase
        .from('roles')
        .insert({ company_id: access.companyId, code: v.code, name: v.name, description: emptyToNull(v.description) })
        .select('id')
        .single()
      if (error) throw error
      return data.id
    },
    onSuccess: async (id) => {
      await queryClient.invalidateQueries({ queryKey: rolesKey })
      toast.success(role ? 'Role diperbarui' : 'Role ditambahkan')
      onSaved(id)
    },
    onError: (e) => toast.error('Gagal menyimpan role', toUserMessage(e)),
  })

  return (
    <Modal open onClose={onClose} title={role ? 'Ubah role' : 'Role baru'} dismissible={!save.isPending}>
      <form noValidate className="space-y-4" onSubmit={handleSubmit((v) => save.mutate(v))}>
        <Field
          label="Kode"
          htmlFor="role-code"
          required
          error={errors.code?.message}
          hint={role ? 'Kode tidak dapat diubah.' : 'Contoh: SUPERVISOR. Kode OWNER, ADMIN, KASIR, GUDANG sudah dipakai role bawaan.'}
        >
          <Input id="role-code" invalid={!!errors.code} disabled={role !== null} autoComplete="off" {...register('code')} />
        </Field>
        <Field label="Nama" htmlFor="role-name" required error={errors.name?.message}>
          <Input id="role-name" invalid={!!errors.name} {...register('name')} />
        </Field>
        <Field label="Deskripsi" htmlFor="role-desc" error={errors.description?.message}>
          <Textarea id="role-desc" invalid={!!errors.description} {...register('description')} />
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            Batal
          </Button>
          <Button type="submit" loading={save.isPending}>
            Simpan
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function PermissionMatrix({ role, catalog, canManage }: { role: Role; catalog: PermissionRow[]; canManage: boolean }) {
  const { access, refresh } = useAccess()
  const queryClient = useQueryClient()
  const toast = useToast()
  const stored = useRolePermissionIds(role.id)

  if (stored.isPending) return <LoadingBlock />
  if (stored.error) return <ErrorState error={stored.error} onRetry={() => void stored.refetch()} />

  const locked = role.is_system && role.code === 'OWNER'
  return (
    <MatrixEditor
      // Dipasang ulang saat data tersimpan berubah supaya draf selalu dimulai dari kondisi database.
      key={`${role.id}:${stored.dataUpdatedAt}`}
      role={role}
      catalog={catalog}
      stored={stored.data}
      readOnly={locked || !canManage}
      locked={locked}
      grantable={(code) => access.permissions.includes(code)}
      onSave={async (add, remove) => {
        if (remove.length > 0) {
          const { error } = await supabase
            .from('role_permissions')
            .delete()
            .eq('role_id', role.id)
            .in('permission_id', remove)
          if (error) throw error
        }
        if (add.length > 0) {
          const { error } = await supabase
            .from('role_permissions')
            .insert(add.map((permission_id) => ({ role_id: role.id, permission_id })))
          if (error) throw error
        }
        await queryClient.invalidateQueries({ queryKey: [...rolesKey, 'permissions', role.id] })
        await refresh() // peran pengguna sendiri mungkin ikut berubah
        toast.success('Izin role tersimpan')
      }}
      onError={(e) => toast.error('Gagal menyimpan izin', toUserMessage(e))}
    />
  )
}

interface MatrixEditorProps {
  role: Role
  catalog: PermissionRow[]
  stored: ReadonlySet<string>
  readOnly: boolean
  locked: boolean
  grantable: (code: string) => boolean
  onSave: (add: string[], remove: string[]) => Promise<void>
  onError: (e: unknown) => void
}

function MatrixEditor({ role, catalog, stored, readOnly, locked, grantable, onSave, onError }: MatrixEditorProps) {
  const [draft, setDraft] = useState<Set<string>>(() => new Set(stored))
  const [saving, setSaving] = useState(false)
  const groups = useMemo(() => groupByModule(catalog), [catalog])
  const { add, remove } = diffIds(stored, draft)
  const dirty = add.length + remove.length > 0

  function toggle(p: PermissionRow, on: boolean) {
    setDraft((prev) => {
      const next = new Set(prev)
      if (on) next.add(p.id)
      else next.delete(p.id)
      return next
    })
  }

  function toggleGroup(items: PermissionRow[], on: boolean) {
    setDraft((prev) => {
      const next = new Set(prev)
      for (const p of items) {
        if (on && !grantable(p.code)) continue
        if (on) next.add(p.id)
        else next.delete(p.id)
      }
      return next
    })
  }

  async function handleSave() {
    setSaving(true)
    try {
      await onSave(add, remove)
    } catch (e) {
      onError(e)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      {locked && <Notice tone="info">Izin role OWNER bersifat tetap dan tidak dapat diubah.</Notice>}
      {!locked && !readOnly && (
        <p className="mb-3 text-sm text-slate-600">
          Anda hanya dapat memberikan izin yang Anda miliki sendiri; izin lain tampil redup.
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {groups.map((g) => {
          const selectable = g.items.filter((p) => grantable(p.code) || draft.has(p.id))
          const allOn = g.items.every((p) => draft.has(p.id))
          const someOn = g.items.some((p) => draft.has(p.id))
          return (
            <fieldset key={g.module} className="rounded-lg border border-slate-200 p-3" disabled={readOnly}>
              <legend className="px-1 text-sm font-semibold text-slate-900">{moduleLabel(g.module)}</legend>
              <label className="mb-1 flex items-center gap-2 text-xs text-slate-600">
                <Checkbox
                  checked={allOn}
                  ref={(el) => {
                    if (el) el.indeterminate = someOn && !allOn
                  }}
                  disabled={readOnly || selectable.length === 0}
                  onChange={(e) => toggleGroup(g.items, e.target.checked)}
                  aria-label={`Pilih semua izin ${moduleLabel(g.module)}`}
                />
                Pilih semua
              </label>
              <ul className="space-y-1">
                {g.items.map((p) => {
                  const on = draft.has(p.id)
                  const blocked = !readOnly && !on && !grantable(p.code)
                  return (
                    <li key={p.id}>
                      <label className={cn('flex items-start gap-2 py-0.5 text-sm', blocked && 'opacity-50')}>
                        <Checkbox
                          className="mt-0.5"
                          checked={on}
                          disabled={readOnly || blocked}
                          onChange={(e) => toggle(p, e.target.checked)}
                        />
                        <span>
                          <span className="block text-slate-800">{p.description}</span>
                          <code className="text-[11px] text-slate-500">{p.code}</code>
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </fieldset>
          )
        })}
      </div>
      {!readOnly && (
        <div className="sticky bottom-0 mt-4 flex items-center justify-end gap-3 border-t border-slate-200 bg-white/95 py-3 backdrop-blur">
          {dirty && (
            <span className="text-sm text-slate-600">
              {add.length > 0 && `+${add.length} izin`}
              {add.length > 0 && remove.length > 0 && ', '}
              {remove.length > 0 && `−${remove.length} izin`}
            </span>
          )}
          <Button variant="secondary" disabled={!dirty || saving} onClick={() => setDraft(new Set(stored))}>
            Batalkan
          </Button>
          <Button loading={saving} disabled={!dirty} onClick={() => void handleSave()}>
            Simpan izin “{role.name}”
          </Button>
        </div>
      )}
    </div>
  )
}

export function RolesPage() {
  useDocumentTitle('Role & Izin')
  const { can } = useAccess()
  const canManage = can('roles.manage')
  const toast = useToast()
  const queryClient = useQueryClient()
  const roles = useRoles()
  const catalog = usePermissionCatalog()

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [form, setForm] = useState<{ role: Role | null } | null>(null)
  const [deleting, setDeleting] = useState<Role | null>(null)

  const list = roles.data
  const selected = list?.find((r) => r.id === selectedId) ?? list?.[0] ?? null

  const remove = useMutation({
    mutationFn: async (r: Role) => {
      const { data, error } = await supabase.from('roles').delete().eq('id', r.id).select('id')
      if (error) throw error
      if (data.length === 0) throw new Error('Role tidak ditemukan atau Anda tidak berwenang menghapusnya.')
    },
    onSuccess: async () => {
      setDeleting(null)
      setSelectedId(null)
      await queryClient.invalidateQueries({ queryKey: rolesKey })
      await queryClient.invalidateQueries({ queryKey: permissionsKey })
      toast.success('Role dihapus')
    },
    onError: (e) => toast.error('Gagal menghapus role', toUserMessage(e)),
  })

  let body
  if (roles.isPending || catalog.isPending) body = <LoadingBlock />
  else if (roles.error || catalog.error)
    body = (
      <ErrorState
        error={roles.error ?? catalog.error}
        onRetry={() => {
          void roles.refetch()
          void catalog.refetch()
        }}
      />
    )
  else if (!list || list.length === 0)
    body = <EmptyState icon={ShieldCheck} title="Belum ada role" description="Role bawaan dibuat saat perusahaan didirikan." />
  else
    body = (
      <div className="grid items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <Card className="p-2">
          <ul aria-label="Daftar role">
            {list.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(r.id)}
                  aria-current={r.id === selected?.id ? 'true' : undefined}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm',
                    r.id === selected?.id ? 'bg-brand-50 font-medium text-slate-900' : 'text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <span className="min-w-0 truncate">{r.name}</span>
                  {r.is_system && <Badge>Bawaan</Badge>}
                </button>
              </li>
            ))}
          </ul>
        </Card>

        {selected && (
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900">{selected.name}</h2>
                <p className="text-xs text-slate-500">
                  <code>{selected.code}</code>
                  {selected.description && ` · ${selected.description}`}
                </p>
              </div>
              {canManage && (
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setForm({ role: selected })}>
                    <Pencil className="size-4" /> Ubah
                  </Button>
                  {!selected.is_system && (
                    <Button size="sm" variant="secondary" onClick={() => setDeleting(selected)}>
                      <Trash2 className="size-4 text-red-600" /> Hapus
                    </Button>
                  )}
                </div>
              )}
            </div>
            <PermissionMatrix role={selected} catalog={catalog.data ?? []} canManage={canManage} />
          </Card>
        )}
      </div>
    )

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Role & Izin"
        description="Kelompokkan izin ke dalam role, lalu berikan role kepada pengguna."
        actions={
          canManage && (
            <Button onClick={() => setForm({ role: null })}>
              <Plus className="size-4" /> Role baru
            </Button>
          )
        }
      />
      {body}

      {form && (
        <RoleFormModal
          role={form.role}
          onClose={() => setForm(null)}
          onSaved={(id) => {
            setSelectedId(id)
            setForm(null)
          }}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
        title="Hapus role?"
        description={`Role “${deleting?.name ?? ''}” dan seluruh izinnya akan dihapus. Role yang masih dipakai pengguna tidak dapat dihapus.`}
        confirmLabel="Hapus"
        busy={remove.isPending}
      />
    </div>
  )
}
