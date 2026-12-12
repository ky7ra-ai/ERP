import { describe, expect, it } from 'vitest'
import { emptyToNull, parseDecimalId, sanitizeSearch } from './parse'

describe('parseDecimalId', () => {
  it.each([
    ['1500000', 1500000],
    ['1.500.000', 1500000],
    ['1.500.000,50', 1500000.5],
    ['12,5', 12.5],
    ['0,5', 0.5],
    ['0.5', 0.5],
    ['1.5', 1.5],
    ['12.345', 12345],
    ['Rp 150.000', 150000],
    ['rp.2.500', 2500],
    ['  42  ', 42],
    ['0', 0],
  ])('membaca %j sebagai %d', (input, expected) => {
    expect(parseDecimalId(input)).toBe(expected)
  })

  it.each([[''], ['   '], ['abc'], ['1,2,3'], ['1.2.3'], ['12a'], ['--5'], ['1e5']])(
    'menolak %j',
    (input) => {
      expect(parseDecimalId(input)).toBeNull()
    },
  )

  it('menerima angka asli dan menolak NaN/Infinity', () => {
    expect(parseDecimalId(15)).toBe(15)
    expect(parseDecimalId(Number.NaN)).toBeNull()
    expect(parseDecimalId(Number.POSITIVE_INFINITY)).toBeNull()
    expect(parseDecimalId(null)).toBeNull()
    expect(parseDecimalId(undefined)).toBeNull()
  })

  it('mengembalikan nilai negatif apa adanya (validasi rentang dilakukan pemanggil)', () => {
    expect(parseDecimalId('-5')).toBe(-5)
  })
})

describe('emptyToNull', () => {
  it('mengubah teks kosong menjadi null dan memangkas spasi', () => {
    expect(emptyToNull('')).toBeNull()
    expect(emptyToNull('   ')).toBeNull()
    expect(emptyToNull(undefined)).toBeNull()
    expect(emptyToNull(null)).toBeNull()
    expect(emptyToNull('  abc ')).toBe('abc')
  })
})

describe('sanitizeSearch', () => {
  it('membuang karakter yang bermakna di sintaks filter PostgREST', () => {
    expect(sanitizeSearch('a,b(c)d')).toBe('a b c d')
    expect(sanitizeSearch('x%,company_id.neq.1')).toBe('x company.id.neq.1'.replace('company.id', 'company id'))
    expect(sanitizeSearch(`kabel "usb" 'c'`)).toBe('kabel usb c')
  })

  it('membatasi panjang dan merapikan spasi', () => {
    expect(sanitizeSearch('  a    b  ')).toBe('a b')
    expect(sanitizeSearch('x'.repeat(200))).toHaveLength(80)
  })
})
