import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrapAs } from '@/lib/db'
import type { Tables } from '@/types/database'

export type Role = Tables<'roles'>
export type PermissionRow = Pick<Tables<'permissions'>, 'id' | 'code' | 'module' | 'action' | 'description'>

export const rolesKey = ['settings', 'roles'] as const
export const usersKey = ['settings', 'users'] as const
export const permissionsKey = ['settings', 'permission-catalog'] as const

export function useRoles() {
  return useQuery({
    queryKey: [...rolesKey, 'list'],
    queryFn: async () => unwrapAs<Role[]>(await supabase.from('roles').select('*').order('name')),
  })
}

/** Katalog izin bersifat tetap (diisi migration), jadi cukup dimuat sekali per sesi. */
export function usePermissionCatalog() {
  return useQuery({
    queryKey: permissionsKey,
    staleTime: Infinity,
    queryFn: async () =>
      unwrapAs<PermissionRow[]>(
        await supabase.from('permissions').select('id,code,module,action,description').order('module').order('code'),
      ),
  })
}

export function useRolePermissionIds(roleId: string | null) {
  return useQuery({
    queryKey: [...rolesKey, 'permissions', roleId],
    enabled: roleId !== null,
    queryFn: async () => {
      const rows = unwrapAs<Array<{ permission_id: string }>>(
        await supabase.from('role_permissions').select('permission_id').eq('role_id', roleId as string),
      )
      return new Set(rows.map((r) => r.permission_id))
    },
  })
}

export interface ModuleGroup {
  module: string
  items: PermissionRow[]
}

export function groupByModule(perms: PermissionRow[]): ModuleGroup[] {
  const map = new Map<string, PermissionRow[]>()
  for (const p of perms) {
    const list = map.get(p.module)
    if (list) list.push(p)
    else map.set(p.module, [p])
  }
  return [...map].map(([module, items]) => ({ module, items }))
}

/** Selisih pilihan izin terhadap yang tersimpan. */
export function diffIds(before: ReadonlySet<string>, after: ReadonlySet<string>) {
  return {
    add: [...after].filter((id) => !before.has(id)),
    remove: [...before].filter((id) => !after.has(id)),
  }
}
