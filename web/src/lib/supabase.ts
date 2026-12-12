import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { env } from '@/lib/env'

// Bila konfigurasi salah, main.tsx menampilkan layar galat dan tidak memasang aplikasi,
// sehingga nilai cadangan di bawah tidak pernah dipakai untuk memanggil jaringan.
export const supabase = createClient<Database>(
  env.errors.length ? 'https://invalid.invalid' : env.url,
  env.errors.length ? 'invalid' : env.publishableKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  },
)
