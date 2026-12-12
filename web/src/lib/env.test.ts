import { describe, expect, it } from 'vitest'
import { checkEnv, looksLikeSecretKey } from './env'

function jwt(payload: object): string {
  const b64 = (o: object) =>
    btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.signature`
}

describe('looksLikeSecretKey', () => {
  it('mengenali secret key baru dan JWT service_role', () => {
    expect(looksLikeSecretKey('sb_secret_abc123')).toBe(true)
    expect(looksLikeSecretKey(jwt({ role: 'service_role' }))).toBe(true)
  })

  it('tidak menandai publishable key maupun anon key', () => {
    expect(looksLikeSecretKey('sb_publishable_abc123')).toBe(false)
    expect(looksLikeSecretKey(jwt({ role: 'anon' }))).toBe(false)
    expect(looksLikeSecretKey('bukan-jwt')).toBe(false)
    expect(looksLikeSecretKey('a.b.c')).toBe(false)
  })
})

describe('checkEnv', () => {
  const good = {
    VITE_SUPABASE_URL: 'https://abc.supabase.co/',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_xyz',
  }

  it('menerima konfigurasi benar dan merapikan garis miring akhir', () => {
    const r = checkEnv(good)
    expect(r.errors).toEqual([])
    expect(r.url).toBe('https://abc.supabase.co')
    expect(r.enableSignup).toBe(false)
  })

  it('membaca VITE_ENABLE_SIGNUP', () => {
    expect(checkEnv({ ...good, VITE_ENABLE_SIGNUP: 'true' }).enableSignup).toBe(true)
    expect(checkEnv({ ...good, VITE_ENABLE_SIGNUP: 'TRUE' }).enableSignup).toBe(true)
    expect(checkEnv({ ...good, VITE_ENABLE_SIGNUP: 'yes' }).enableSignup).toBe(false)
  })

  it('melaporkan nilai yang hilang', () => {
    expect(checkEnv({}).errors).toHaveLength(2)
  })

  it('menolak URL non-https (kecuali localhost) dan URL tidak valid', () => {
    expect(checkEnv({ ...good, VITE_SUPABASE_URL: 'http://abc.supabase.co' }).errors.join(' ')).toMatch(/https/)
    expect(checkEnv({ ...good, VITE_SUPABASE_URL: 'http://localhost:54321' }).errors).toEqual([])
    expect(checkEnv({ ...good, VITE_SUPABASE_URL: 'bukan url' }).errors.join(' ')).toMatch(/valid/)
  })

  it('MEMBLOKIR kunci rahasia di frontend', () => {
    const r = checkEnv({ ...good, VITE_SUPABASE_PUBLISHABLE_KEY: jwt({ role: 'service_role' }) })
    expect(r.errors.join(' ')).toMatch(/RAHASIA/)
    expect(checkEnv({ ...good, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_zzz' }).errors.join(' ')).toMatch(/RAHASIA/)
  })
})
