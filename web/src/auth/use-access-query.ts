import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { parseAccess, type Access } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'

export function accessQueryKey(userId: string | undefined) {
  return ['access', userId] as const
}

/**
 * Memuat akses pengguna dari RPC my_access(). Dimuat ulang saat jendela difokuskan kembali
 * agar perubahan peran, izin, atau penonaktifan akun cepat tercermin di menu.
 * (Menu hanya kenyamanan UI — penegakan sebenarnya ada di RLS/RPC.)
 */
export function useAccessQuery() {
  const { user } = useAuth()
  return useQuery<Access | null>({
    queryKey: accessQueryKey(user?.id),
    enabled: Boolean(user),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_access')
      if (error) throw error
      return parseAccess(data)
    },
  })
}
