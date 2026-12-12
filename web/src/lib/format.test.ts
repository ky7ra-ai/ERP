import { describe, expect, it } from 'vitest'
import {
  formatDate,
  formatDateOnly,
  formatDateTime,
  formatNumber,
  formatRupiah,
  toInputNumber,
} from './format'

// Intl memakai spasi tak-terputus (U+00A0) setelah "Rp"; samakan agar uji stabil antar-lingkungan.
const norm = (s: string) => s.replace(/\u00a0/g, ' ')

describe('formatRupiah', () => {
  it('memformat bilangan bulat tanpa desimal', () => {
    expect(norm(formatRupiah(1500000))).toBe('Rp 1.500.000')
    expect(norm(formatRupiah(0))).toBe('Rp 0')
  })

  it('menampilkan dua desimal bila ada pecahan', () => {
    expect(norm(formatRupiah(1500.5))).toBe('Rp 1.500,50')
  })

  it('menampilkan tanda strip untuk nilai kosong/tidak valid', () => {
    expect(formatRupiah(null)).toBe('—')
    expect(formatRupiah(undefined)).toBe('—')
    expect(formatRupiah(Number.NaN)).toBe('—')
  })
})

describe('formatNumber', () => {
  it('memakai pemisah ribuan titik dan desimal koma', () => {
    expect(formatNumber(1234.5)).toBe('1.234,5')
    expect(formatNumber(null)).toBe('—')
  })
})

describe('formatDateTime / formatDate (Asia/Jakarta, UTC+7)', () => {
  it('menggeser UTC ke WIB', () => {
    expect(formatDateTime('2026-12-11T08:57:00Z')).toBe('11/12/2026 15:57')
  })

  it('tengah malam WIB tampil 00:xx, bukan 24:xx, dan tanggal berpindah', () => {
    expect(formatDateTime('2026-12-10T17:00:00Z')).toBe('11/12/2026 00:00')
    expect(formatDate('2026-12-10T17:00:00Z')).toBe('11/12/2026')
  })

  it('menangani nilai kosong/tidak valid', () => {
    expect(formatDateTime(null)).toBe('—')
    expect(formatDateTime('bukan tanggal')).toBe('—')
    expect(formatDate(undefined)).toBe('—')
  })
})

describe('formatDateOnly', () => {
  it('mengubah YYYY-MM-DD menjadi DD/MM/YYYY tanpa pergeseran zona waktu', () => {
    expect(formatDateOnly('2026-12-11')).toBe('11/12/2026')
    expect(formatDateOnly('2026-01-01')).toBe('01/01/2026')
    expect(formatDateOnly('')).toBe('—')
    expect(formatDateOnly('xx')).toBe('—')
  })
})

describe('toInputNumber', () => {
  it('memakai koma desimal', () => {
    expect(toInputNumber(12.5)).toBe('12,5')
    expect(toInputNumber(150000)).toBe('150000')
    expect(toInputNumber(null)).toBe('')
  })
})
