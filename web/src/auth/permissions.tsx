import type { ReactNode } from 'react'
import { ShieldAlert } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import type { PermissionCode } from '@/lib/permissions'
import { EmptyState } from '@/components/ui/card'

export function ForbiddenState() {
  return (
    <EmptyState
      icon={ShieldAlert}
      title="Anda tidak memiliki akses ke halaman ini"
      description="Hubungi pemilik atau admin bila Anda merasa seharusnya dapat mengaksesnya."
    />
  )
}

/** Melindungi satu rute: menampilkan halaman "tidak berwenang" bila izin kurang. */
export function RequirePermission({ permission, children }: { permission: PermissionCode; children: ReactNode }) {
  const { can } = useAccess()
  return can(permission) ? <>{children}</> : <ForbiddenState />
}

interface CanProps {
  /** Izin tunggal. */
  permission?: PermissionCode
  /** Cukup salah satu dari daftar ini. */
  any?: PermissionCode[]
  fallback?: ReactNode
  children: ReactNode
}

/** Menampilkan anak hanya bila pengguna punya izin (kenyamanan UI; RLS tetap penegak utama). */
export function Can({ permission, any, fallback = null, children }: CanProps) {
  const { can, canAny } = useAccess()
  const allowed = permission ? can(permission) : any ? canAny(...any) : false
  return allowed ? <>{children}</> : <>{fallback}</>
}
