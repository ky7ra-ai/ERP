import { describe, expect, it } from 'vitest'
import { activeTab, TABS } from './tabs'

describe('activeTab', () => {
  const label = (p: string) => activeTab(p)?.label ?? null

  it('beranda adalah Kasir', () => {
    expect(label('/')).toBe('Kasir')
  })
  it('produk dan master barang masuk Stok', () => {
    expect(label('/stok')).toBe('Stok')
    expect(label('/produk')).toBe('Stok')
    expect(label('/produk/baru')).toBe('Stok')
    expect(label('/produk/abc-123')).toBe('Stok')
    expect(label('/master/kategori')).toBe('Stok')
    expect(label('/master/gudang')).toBe('Stok')
  })
  it('supplier dan pelanggan masuk Lainnya', () => {
    expect(label('/lainnya')).toBe('Lainnya')
    expect(label('/master/supplier')).toBe('Lainnya')
    expect(label('/master/pelanggan')).toBe('Lainnya')
  })
  it('pengaturan masuk Akun', () => {
    expect(label('/akun')).toBe('Akun')
    expect(label('/pengaturan/pengguna')).toBe('Akun')
    expect(label('/pengaturan/audit')).toBe('Akun')
  })
  it('jalur asing tidak cocok dan awalan tidak salah kaprah', () => {
    expect(label('/tidak-ada')).toBeNull()
    expect(label('/produksi')).toBeNull()
    expect(label('/stokk')).toBeNull()
  })
  it('ada tepat empat tab', () => {
    expect(TABS.map((t) => t.label)).toEqual(['Kasir', 'Stok', 'Lainnya', 'Akun'])
  })
})
