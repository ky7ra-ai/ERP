import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { AuthContext, type AuthContextValue } from '@/auth/auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const lastUserId = useRef<string | null>(null)

  useEffect(() => {
    let active = true

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return
        lastUserId.current = data.session?.user.id ?? null
        setSession(data.session)
      })
      .catch(() => {
        /* tanpa sesi: biarkan sebagai signed-out */
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    // Catatan: jangan memanggil API Supabase lain di dalam callback ini (berisiko deadlock).
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      const nextId = next?.user.id ?? null
      const userChanged = lastUserId.current !== null && nextId !== null && nextId !== lastUserId.current
      // Bersihkan cache agar data pengguna sebelumnya tidak bocor ke pengguna berikutnya.
      if (event === 'SIGNED_OUT' || userChanged) queryClient.clear()
      lastUserId.current = nextId
      setSession(next)
      setLoading(false)
    })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [queryClient])

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }, [])

  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    })
    if (error) throw error
    return { needsConfirmation: data.session === null }
  }, [])

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({ session, user: session?.user ?? null, loading, signIn, signUp, signOut }),
    [session, loading, signIn, signUp, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
