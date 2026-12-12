/** Ringkasan akses pengguna dari RPC `my_access()`. */
export interface Access {
  userId: string
  fullName: string
  companyId: string | null
  companyName: string | null
  isActive: boolean
  roles: string[]
  permissions: string[]
}

/** Akses yang sudah punya perusahaan (siap dipakai aplikasi). */
export type ReadyAccess = Access & { companyId: string; companyName: string }

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string')
}

/** Memvalidasi JSON dari `my_access()` secara defensif. Mengembalikan null bila tidak ada profil. */
export function parseAccess(raw: unknown): Access | null {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  if (typeof o.user_id !== 'string') return null
  return {
    userId: o.user_id,
    fullName: typeof o.full_name === 'string' ? o.full_name : '',
    companyId: typeof o.company_id === 'string' ? o.company_id : null,
    companyName: typeof o.company_name === 'string' ? o.company_name : null,
    isActive: o.is_active === true,
    roles: isStringArray(o.roles) ? o.roles : [],
    permissions: isStringArray(o.permissions) ? o.permissions : [],
  }
}

export function isReady(access: Access): access is ReadyAccess {
  return access.companyId !== null && access.companyName !== null
}
