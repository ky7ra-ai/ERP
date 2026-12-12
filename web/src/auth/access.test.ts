import { describe, expect, it } from 'vitest'
import { isReady, parseAccess } from './access'

const full = {
  user_id: 'u1',
  full_name: 'Budi',
  company_id: 'c1',
  company_name: 'Toko Edison',
  is_active: true,
  roles: ['OWNER'],
  permissions: ['products.view', 'products.create'],
}

describe('parseAccess', () => {
  it('memetakan JSON my_access() ke objek Access', () => {
    expect(parseAccess(full)).toEqual({
      userId: 'u1',
      fullName: 'Budi',
      companyId: 'c1',
      companyName: 'Toko Edison',
      isActive: true,
      roles: ['OWNER'],
      permissions: ['products.view', 'products.create'],
    })
  })

  it('mengembalikan null bila tidak ada profil atau bentuknya salah', () => {
    expect(parseAccess(null)).toBeNull()
    expect(parseAccess(undefined)).toBeNull()
    expect(parseAccess('x')).toBeNull()
    expect(parseAccess([])).toBeNull()
    expect(parseAccess({})).toBeNull()
    expect(parseAccess({ user_id: 5 })).toBeNull()
  })

  it('menangani pengguna yang belum punya perusahaan', () => {
    const a = parseAccess({ ...full, company_id: null, company_name: null, roles: [], permissions: [] })
    expect(a?.companyId).toBeNull()
    expect(a && isReady(a)).toBe(false)
  })

  it('bersikap defensif: izin/role non-array diabaikan, is_active harus tepat true', () => {
    const a = parseAccess({ ...full, roles: 'OWNER', permissions: [1, 2], is_active: 'true' })
    expect(a?.roles).toEqual([])
    expect(a?.permissions).toEqual([])
    expect(a?.isActive).toBe(false)
  })

  it('isReady benar bila perusahaan ada', () => {
    const a = parseAccess(full)
    expect(a && isReady(a)).toBe(true)
  })
})
