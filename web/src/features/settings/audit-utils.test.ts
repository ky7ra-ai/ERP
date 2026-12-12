import { describe, expect, it } from 'vitest'
import { changeRows, dayStartIso, nextDayStartIso, showValue } from '@/features/settings/audit-utils'

describe('batas tanggal WIB', () => {
  it('awal hari WIB = 17:00 UTC hari sebelumnya', () => {
    expect(dayStartIso('2026-12-12')).toBe('2026-12-11T17:00:00.000Z')
  })
  it('hari berikutnya melewati batas bulan', () => {
    expect(nextDayStartIso('2026-12-31')).toBe('2026-12-31T17:00:00.000Z')
  })
  it('menolak format tidak valid', () => {
    expect(dayStartIso('12/12/2026')).toBeNull()
    expect(dayStartIso('2026-13-45')).toBeNull()
    expect(nextDayStartIso('')).toBeNull()
  })
})

describe('changeRows', () => {
  it('UPDATE hanya memuat kolom berubah dan mengabaikan updated_at', () => {
    const rows = changeRows({
      action: 'UPDATE',
      old_data: { name: 'A', price: 1, updated_at: 'x' },
      new_data: { name: 'B', price: 1, updated_at: 'y' },
      changed_fields: ['name', 'updated_at'],
    })
    expect(rows).toEqual([{ field: 'name', before: 'A', after: 'B' }])
  })
  it('INSERT memuat seluruh kolom baru', () => {
    const rows = changeRows({ action: 'INSERT', old_data: null, new_data: { b: 2, a: 1 }, changed_fields: null })
    expect(rows.map((r) => r.field)).toEqual(['a', 'b'])
    expect(rows[0].before).toBeUndefined()
  })
  it('DELETE memuat kolom lama', () => {
    const rows = changeRows({ action: 'DELETE', old_data: { a: 1 }, new_data: null, changed_fields: null })
    expect(rows).toEqual([{ field: 'a', before: 1, after: undefined }])
  })
})

describe('showValue', () => {
  it('memformat tipe dasar', () => {
    expect(showValue(null)).toBe('—')
    expect(showValue('')).toBe('(kosong)')
    expect(showValue(true)).toBe('ya')
    expect(showValue(5)).toBe('5')
    expect(showValue({ a: 1 })).toBe('{"a":1}')
  })
})
