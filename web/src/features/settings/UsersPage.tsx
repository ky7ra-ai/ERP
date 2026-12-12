import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Power, ShieldCheck, Trash2, Users } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import { supabase } from '@/lib/supabase'
import { unwrapAs } from '@/lib/db'
import { formatDate } from '@/lib/format'
import { moduleLabel } from '@/lib/permissions'
import { toUserMessage } from '@/lib/errors'
import { useDocumentTitle } from '@/lib/hooks'
import { Button, IconButton } from '@/components/ui/button'
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader } from '@/components/ui/card'
import { Checkbox, Field, Select } from '@/components/ui/form'
import { ConfirmDialog, Modal } from '@/components/ui/modal'
import { Table, TableWrap, Td, Th } from '@/components/ui/table'
import { useToast } from '@/components/ui/toast-context'
import { SearchBox } from '@/features/master/shared'
import { usePermissionCatalog, useRoles, usersKey, type Role } from '@/features/settings/queries'

interface UserRow {
  id: string
  full_name: string
  phone: string | null
  is_active: boolean
  created_at: string
}

function useCompanyUsers(companyId: string) {
  return useQuery({
    queryKey: [...usersKey, 'list', companyId],
    queryFn: async () => {
      const [profiles, userRoles] = await Promise.all([
        supabase
          .from('profiles')
          .select('id,full_name,phone,is_active,created_at')
          .eq('company_id', companyId)
          .order('full_name'),
        supabase.from('user_roles').select('user_id,role_id').eq('company_id', companyId),
      ])
      if (profiles.error) throw profiles.error
      if (userRoles.error) throw userRoles.error
      const rolesByUser = new Map<string, Set<string>>()
      for (const ur of userRoles.data) {
        const set = rolesByUser.get(ur.user_id) ?? new Set<string>()
        set.add(ur.role_id)
        rolesByUser.set(ur.user_id, set)
      }
      return { users: profiles.data as UserRow[], rolesByUser }
    },
  })
}

interface Override {
  id: string
  permission_id: string
  granted: boolean
}

function useOverrides(userId: string) {
  return useQuery({
    queryKey: [...usersKey, 'overrides', userId],
    queryFn: async () =>
      unwrapAs<Override[]>(
        await supabase.from('user_permission_overrides').select('id,permission_id,granted').eq('user_id', userId),
      ),
  })
}

function AccessModal({
  user,
  roles,
  assigned,
  canManage,
  onClose,
}: {
  user: UserRow
  roles: Role[]
  assigned: ReadonlySet<string>
  canManage: boolean
  onClose: () => void
}) {
  const { access, refresh } = useAccess()
  const queryClient = useQueryClient()
  const toast = useToast()
  const catalog = usePermissionCatalog()
  const overrides = useOverrides(user.id)
  const [newPerm, setNewPerm] = useState('')
  const [newMode, setNewMode] = useState<'grant' | 'deny'>('grant')

  const permById = useMemo(() => new Map((catalog.data ?? []).map((p) => [p.id, p])), [catalog.data])
  const used = new Set((overrides.data ?? []).map((o) => o.permission_id))
  const refreshAll = async () => {
    await queryClient.invalidateQueries({ queryKey: usersKey })
    if (user.id === access.userId) await refresh()
  }

  const toggleRole = useMutation({
    mutationFn: async ({ roleId, on }: { roleId: string; on: boolean }) => {
      if (on) {
        const { error } = await supabase.from('user_roles').insert({ company_id: access.companyId, user_id: user.id, role_id: roleId })
        if (error) throw error
      } else {
        const { data, error } = await supabase
          .from('user_roles')
          .delete()
          .eq('user_id', user.id)
          .eq('role_id', roleId)
          .select('id')
        if (error) throw error
        if (data.length === 0) throw new Error('Role tidak ditemukan atau Anda tidak berwenang mencabutnya.')
      }
    },
    onSuccess: refreshAll,
    onError: (e) => toast.error('Gagal mengubah role pengguna', toUserMessage(e)),
  })

  const addOverride = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('user_permission_overrides').insert({
        company_id: access.companyId,
        user_id: user.id,
        permission_id: newPerm,
        granted: newMode === 'grant',
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setNewPerm('')
      await queryClient.invalidateQueries({ queryKey: [...usersKey, 'overrides', user.id] })
      await refreshAll()
    },
    onError: (e) => toast.error('Gagal menambah pengecualian', toUserMessage(e)),
  })

  const removeOverride = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from('user_permission_overrides').delete().eq('id', id).select('id')
      if (error) throw error
      if (data.length === 0) throw new Error('Pengecualian tidak ditemukan atau Anda tidak berwenang menghapusnya.')
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...usersKey, 'overrides', user.id] })
      await refreshAll()
    },
    onError: (e) => toast.error('Gagal menghapus pengecualian', toUserMessage(e)),
  })

  const busy = toggleRole.isPending || addOverride.isPending || removeOverride.isPending
  const options = (catalog.data ?? []).filter((p) => !used.has(p.id))

  return (
    <Modal open onClose={onClose} title={`Akses: ${user.full_name || 'Tanpa nama'}`} size="lg">
      <div className="space-y-6">
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-900">Role</h3>
          <ul className="space-y-1">
            {roles.map((r) => (
              <li key={r.id}>
                <label className="flex items-start gap-2 py-0.5 text-sm">
                  <Checkbox
                    className="mt-0.5"
                    checked={assigned.has(r.id)}
                    disabled={!canManage || busy}
                    onChange={(e) => toggleRole.mutate({ roleId: r.id, on: e.target.checked })}
                  />
                  <span>
                    <span className="font-medium text-slate-800">{r.name}</span>
                    {r.description && <span className="block text-xs text-slate-500">{r.description}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {canManage && (
            <p className="mt-2 text-xs text-slate-500">
              Anda hanya dapat memberikan role yang seluruh izinnya Anda miliki.
            </p>
          )}
        </section>

        <section>
          <h3 className="mb-1 text-sm font-semibold text-slate-900">Pengecualian izin</h3>
          <p className="mb-2 text-xs text-slate-500">Menambah atau mencabut izin tertentu di luar role. “Tolak” mengalahkan role.</p>
          {overrides.isPending ? (
            <LoadingBlock />
          ) : overrides.error ? (
            <ErrorState error={overrides.error} onRetry={() => void overrides.refetch()} />
          ) : overrides.data.length === 0 ? (
            <p className="text-sm text-slate-500">Tidak ada pengecualian.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {overrides.data.map((o) => {
                const p = permById.get(o.permission_id)
                return (
                  <li key={o.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate text-slate-800">{p?.description ?? 'Izin tidak dikenal'}</span>
                      <code className="text-[11px] text-slate-500">{p?.code ?? o.permission_id}</code>
                    </span>
                    <span className="flex items-center gap-1">
                      <Badge tone={o.granted ? 'green' : 'red'}>{o.granted ? 'Izinkan' : 'Tolak'}</Badge>
                      {canManage && (
                        <IconButton
                          label="Hapus pengecualian"
                          tone="danger"
                          disabled={busy}
                          onClick={() => removeOverride.mutate(o.id)}
                        >
                          <Trash2 className="size-4" />
                        </IconButton>
                      )}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}

          {canManage && (
            <div className="mt-3 grid items-end gap-3 sm:grid-cols-[1fr_9rem_auto]">
              <Field label="Izin" htmlFor="ov-perm">
                <Select id="ov-perm" value={newPerm} onChange={(e) => setNewPerm(e.target.value)} disabled={busy || catalog.isPending}>
                  <option value="">— Pilih izin —</option>
                  {options.map((p) => (
                    <option key={p.id} value={p.id}>
                      {moduleLabel(p.module)} · {p.description}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Jenis" htmlFor="ov-mode">
                <Select id="ov-mode" value={newMode} onChange={(e) => setNewMode(e.target.value === 'deny' ? 'deny' : 'grant')} disabled={busy}>
                  <option value="grant">Izinkan</option>
                  <option value="deny">Tolak</option>
                </Select>
              </Field>
              <Button disabled={newPerm === '' || busy} loading={addOverride.isPending} onClick={() => addOverride.mutate()}>
                Tambah
              </Button>
            </div>
          )}
        </section>

        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export function UsersPage() {
  useDocumentTitle('Pengguna')
  const { access, can } = useAccess()
  const canManage = can('users.manage')
  const toast = useToast()
  const queryClient = useQueryClient()
  const users = useCompanyUsers(access.companyId)
  const roles = useRoles()
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<UserRow | null>(null)
  const [toggling, setToggling] = useState<UserRow | null>(null)

  const roleById = useMemo(() => new Map((roles.data ?? []).map((r) => [r.id, r])), [roles.data])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const all = users.data?.users ?? []
    return q ? all.filter((u) => `${u.full_name} ${u.phone ?? ''}`.toLowerCase().includes(q)) : all
  }, [users.data, search])

  const setActive = useMutation({
    mutationFn: async (u: UserRow) => {
      const { data, error } = await supabase.from('profiles').update({ is_active: !u.is_active }).eq('id', u.id).select('id')
      if (error) throw error
      if (data.length === 0) throw new Error('Pengguna tidak ditemukan atau Anda tidak berwenang mengubahnya.')
      return !u.is_active
    },
    onSuccess: async (active) => {
      setToggling(null)
      await queryClient.invalidateQueries({ queryKey: usersKey })
      toast.success(active ? 'Pengguna diaktifkan' : 'Pengguna dinonaktifkan')
    },
    onError: (e) => toast.error('Gagal mengubah status pengguna', toUserMessage(e)),
  })

  let body
  if (users.isPending || roles.isPending) body = <LoadingBlock />
  else if (users.error || roles.error)
    body = (
      <ErrorState
        error={users.error ?? roles.error}
        onRetry={() => {
          void users.refetch()
          void roles.refetch()
        }}
      />
    )
  else if ((users.data?.users.length ?? 0) === 0)
    body = <EmptyState icon={Users} title="Belum ada pengguna" description="Belum ada pengguna yang terhubung ke perusahaan ini." />
  else
    body = (
      <>
        <div className="border-b border-slate-200 p-4">
          <SearchBox value={search} onChange={setSearch} placeholder="Cari nama atau telepon…" />
        </div>
        <TableWrap>
          <Table>
            <thead>
              <tr>
                <Th>Nama</Th>
                <Th>Role</Th>
                <Th>Status</Th>
                <Th>Bergabung</Th>
                <Th className="text-right">Aksi</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <Td colSpan={5} className="py-8 text-center text-slate-500">
                    Tidak ada pengguna yang cocok.
                  </Td>
                </tr>
              )}
              {filtered.map((u) => {
                const own = u.id === access.userId
                const roleIds = users.data?.rolesByUser.get(u.id) ?? new Set<string>()
                return (
                  <tr key={u.id}>
                    <Td>
                      <span className="font-medium">{u.full_name || 'Tanpa nama'}</span>
                      {own && <span className="ml-2 text-xs text-slate-500">(Anda)</span>}
                      {u.phone && <span className="block text-xs text-slate-500">{u.phone}</span>}
                    </Td>
                    <Td>
                      <div className="flex flex-wrap gap-1">
                        {roleIds.size === 0 && <span className="text-xs text-slate-400">Belum ada role</span>}
                        {[...roleIds].map((id) => (
                          <Badge key={id} tone="blue">
                            {roleById.get(id)?.name ?? 'Role'}
                          </Badge>
                        ))}
                      </div>
                    </Td>
                    <Td>
                      <Badge tone={u.is_active ? 'green' : 'slate'}>{u.is_active ? 'Aktif' : 'Nonaktif'}</Badge>
                    </Td>
                    <Td className="whitespace-nowrap text-xs">{formatDate(u.created_at)}</Td>
                    <Td>
                      <div className="flex items-center justify-end gap-0.5">
                        <IconButton label={`Atur akses ${u.full_name}`} onClick={() => setEditing(u)}>
                          <ShieldCheck className="size-4" />
                        </IconButton>
                        {canManage && !own && (
                          <IconButton
                            label={u.is_active ? `Nonaktifkan ${u.full_name}` : `Aktifkan ${u.full_name}`}
                            onClick={() => setToggling(u)}
                          >
                            <Power className="size-4" />
                          </IconButton>
                        )}
                      </div>
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        </TableWrap>
      </>
    )

  const current = editing ? (users.data?.users.find((u) => u.id === editing.id) ?? editing) : null

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Pengguna" description="Atur role dan izin pengguna yang terhubung ke perusahaan." />
      <Notice tone="info">
        Menambahkan akun baru ke perusahaan belum tersedia dari aplikasi ini karena memerlukan proses di sisi server
        (Edge Function). Daftar di bawah hanya berisi pengguna yang sudah terhubung.
      </Notice>
      <Card className="mt-4">{body}</Card>

      {current && (
        <AccessModal
          user={current}
          roles={roles.data ?? []}
          assigned={users.data?.rolesByUser.get(current.id) ?? new Set<string>()}
          canManage={canManage}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={toggling !== null}
        onClose={() => setToggling(null)}
        onConfirm={() => toggling && setActive.mutate(toggling)}
        title={toggling?.is_active ? 'Nonaktifkan pengguna?' : 'Aktifkan pengguna?'}
        description={
          toggling?.is_active
            ? `${toggling.full_name || 'Pengguna ini'} tidak akan dapat memakai aplikasi sampai diaktifkan kembali.`
            : `${toggling?.full_name || 'Pengguna ini'} dapat memakai aplikasi lagi sesuai role-nya.`
        }
        confirmLabel={toggling?.is_active ? 'Nonaktifkan' : 'Aktifkan'}
        tone={toggling?.is_active ? 'danger' : 'primary'}
        busy={setActive.isPending}
      />
    </div>
  )
}
