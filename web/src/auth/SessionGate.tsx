import { useCallback, useMemo } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AccessContext, useAuth, type AccessContextValue } from '@/auth/auth-context'
import { isReady } from '@/auth/access'
import { accessQueryKey, useAccessQuery } from '@/auth/use-access-query'
import { Button } from '@/components/ui/button'
import { ErrorState, LoadingBlock } from '@/components/ui/card'
import { CenteredCard } from '@/components/layout/Brand'
import { SetupPage } from '@/pages/SetupPage'
import type { PermissionCode } from '@/lib/permissions'

function FullScreenLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-50">
      <LoadingBlock label="Menyiapkan aplikasi…" />
    </div>
  )
}

function Blocked({ title, message }: { title: string; message: string }) {
  const { signOut } = useAuth()
  return (
    <CenteredCard>
      <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
      <p className="mt-2 text-sm text-slate-600">{message}</p>
      <Button variant="secondary" className="mt-6 w-full" onClick={() => void signOut()}>
        Keluar
      </Button>
    </CenteredCard>
  )
}

/**
 * Gerbang untuk seluruh rute terlindungi:
 * belum login → /login · belum punya perusahaan → setup · akun nonaktif → diblokir ·
 * selain itu menyediakan AccessContext (izin) lalu merender rute anak.
 */
export function SessionGate() {
  const { user, loading, signOut } = useAuth()
  const location = useLocation()
  const queryClient = useQueryClient()
  const accessQuery = useAccessQuery()
  const access = accessQuery.data ?? null

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: accessQueryKey(user?.id) })
  }, [queryClient, user?.id])

  const permissionSet = useMemo(() => new Set(access?.permissions ?? []), [access])

  const value = useMemo<AccessContextValue | null>(() => {
    if (!access || !isReady(access)) return null
    return {
      access,
      refresh,
      can: (code: PermissionCode) => permissionSet.has(code),
      canAny: (...codes: PermissionCode[]) => codes.some((c) => permissionSet.has(c)),
    }
  }, [access, permissionSet, refresh])

  if (loading) return <FullScreenLoading />
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />

  if (accessQuery.isPending) return <FullScreenLoading />

  if (accessQuery.isError) {
    return (
      <CenteredCard>
        <ErrorState error={accessQuery.error} onRetry={() => void accessQuery.refetch()} />
        <Button variant="ghost" className="w-full" onClick={() => void signOut()}>
          Keluar
        </Button>
      </CenteredCard>
    )
  }

  if (!access) {
    return (
      <Blocked
        title="Profil akun tidak ditemukan"
        message="Akun Anda belum memiliki profil. Keluar lalu masuk kembali; bila masih terjadi, hubungi pemilik."
      />
    )
  }

  if (!access.isActive) {
    return (
      <Blocked
        title="Akun dinonaktifkan"
        message="Akun Anda tidak aktif. Hubungi pemilik atau admin untuk mengaktifkannya kembali."
      />
    )
  }

  if (!isReady(access)) return <SetupPage defaultName={access.fullName} onDone={refresh} />

  if (!value) return <FullScreenLoading />

  return (
    <AccessContext.Provider value={value}>
      <Outlet />
    </AccessContext.Provider>
  )
}
