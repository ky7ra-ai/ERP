/**
 * Membaca & memvalidasi variabel lingkungan frontend.
 * Aturan proyek: HANYA URL dan publishable key yang boleh ada di frontend.
 */

/** Mengembalikan true bila kunci terlihat seperti kunci rahasia (service_role / secret key). */
export function looksLikeSecretKey(key: string): boolean {
  const k = key.trim()
  if (k.startsWith('sb_secret_')) return true
  const parts = k.split('.')
  if (parts.length === 3) {
    try {
      const b64 = (parts[1] ?? '').replace(/-/g, '+').replace(/_/g, '/')
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
      const payload = JSON.parse(atob(padded)) as { role?: unknown }
      return payload.role === 'service_role'
    } catch {
      return false
    }
  }
  return false
}

export interface EnvCheck {
  url: string
  publishableKey: string
  enableSignup: boolean
  errors: string[]
}

export function checkEnv(raw: {
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_PUBLISHABLE_KEY?: string
  VITE_ENABLE_SIGNUP?: string
}): EnvCheck {
  const errors: string[] = []
  const url = (raw.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '')
  const publishableKey = (raw.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim()

  if (!url) {
    errors.push('VITE_SUPABASE_URL belum diisi.')
  } else {
    try {
      const u = new URL(url)
      if (u.protocol !== 'https:' && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') {
        errors.push('VITE_SUPABASE_URL harus memakai https.')
      }
    } catch {
      errors.push('VITE_SUPABASE_URL bukan URL yang valid.')
    }
  }

  if (!publishableKey) {
    errors.push('VITE_SUPABASE_PUBLISHABLE_KEY belum diisi.')
  } else if (looksLikeSecretKey(publishableKey)) {
    errors.push(
      'Kunci yang dipasang adalah kunci RAHASIA (service_role / secret). Kunci itu tidak boleh ada di frontend. ' +
        'Ganti dengan publishable key (sb_publishable_...) dan putar (rotate) kunci rahasia tersebut di Supabase.',
    )
  }

  return {
    url,
    publishableKey,
    enableSignup: (raw.VITE_ENABLE_SIGNUP ?? '').trim().toLowerCase() === 'true',
    errors,
  }
}

export const env = checkEnv(import.meta.env)
