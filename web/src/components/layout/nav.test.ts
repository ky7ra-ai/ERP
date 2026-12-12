import { describe, expect, it } from 'vitest'
import { NAV, visibleNav } from './nav'
import { PERMISSION_CODES, type PermissionCode } from '@/lib/permissions'

const allow = (...codes: PermissionCode[]) => {
  const s = new Set<string>(codes)
  return (c: PermissionCode) => s.has(c)
}

describe('visibleNav', () => {
  it('menyembunyikan semuanya bila tidak punya izin', () => {
    expect(visibleNav(allow())).toEqual([])
  })

  it('hanya menampilkan menu yang diizinkan dan membuang grup kosong', () => {
    const groups = visibleNav(allow('dashboard.view', 'products.view'))
    expect(groups.map((g) => g.label)).toEqual([null, 'Katalog'])
    expect(groups.flatMap((g) => g.items.map((i) => i.to))).toEqual(['/', '/produk'])
  })

  it('menu supplier & pelanggan memakai izin masing-masing, bukan master.view', () => {
    const groups = visibleNav(allow('suppliers.view'))
    expect(groups.flatMap((g) => g.items.map((i) => i.to))).toEqual(['/master/supplier'])
  })

  it('setiap kode izin di NAV terdaftar di katalog izin', () => {
    const known = new Set<string>(PERMISSION_CODES)
    for (const item of NAV.flatMap((g) => g.items)) {
      for (const code of item.any) expect(known.has(code)).toBe(true)
    }
  })

  it('tidak ada rute ganda', () => {
    const tos = NAV.flatMap((g) => g.items.map((i) => i.to))
    expect(new Set(tos).size).toBe(tos.length)
  })
})
