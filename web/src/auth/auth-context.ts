import { createContext, useContext } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import type { ReadyAccess } from '@/auth/access'
import type { PermissionCode } from '@/lib/permissions'

export interface AuthContextValue {
  session: Session | null
  user: User | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string, fullName: string) => Promise<{ needsConfirmation: boolean }>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth harus dipakai di dalam <AuthProvider>')
  return ctx
}

export interface AccessContextValue {
  access: ReadyAccess
  can: (code: PermissionCode) => boolean
  canAny: (...codes: PermissionCode[]) => boolean
  /** Memuat ulang akses (setelah peran/izin berubah). */
  refresh: () => Promise<void>
}

export const AccessContext = createContext<AccessContextValue | null>(null)

/** Hanya valid di dalam rute yang dilindungi <SessionGate>. */
export function useAccess(): AccessContextValue {
  const ctx = useContext(AccessContext)
  if (!ctx) throw new Error('useAccess hanya valid di dalam rute yang dilindungi <SessionGate>')
  return ctx
}
