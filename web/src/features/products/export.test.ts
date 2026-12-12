import { describe, expect, it } from 'vitest'
import { buildProductSheet, columnsFor } from './export'
import type { ProductListRow } from './types'

const row: ProductListRow = {
  id: '1',
  sku: 'A-1',
  name: 'Kabel',
  barcode: null,
  status: 'active',
  minStock: 5,
  maxStock: null,
  description: '=HYPERLINK("http://x")',
  unitCode: 'PCS',
  category: 'Kabel',
  brand: null,
  prices: { offline: 25000, shopee: 27000 },
  cost: 12000,
}

describe('columnsFor', () => {
  it('menyembunyikan Harga Modal bila tidak berhak', () => {
    expect(columnsFor(true).some((c) => c.key === 'cost_price')).toBe(true)
    expect(columnsFor(false).some((c) => c.key === 'cost_price')).toBe(false)
  })
})

describe('buildProductSheet', () => {
  it('baris pertama = judul tebal, jumlah kolom konsisten di tiap baris', () => {
    const sheet = buildProductSheet([row], true)
    const cols = columnsFor(true)
    expect(sheet).toHaveLength(2)
    expect(sheet[0]).toHaveLength(cols.length)
    expect(sheet[1]).toHaveLength(cols.length)
    expect(sheet[0]?.[0]).toEqual({ value: 'SKU', fontWeight: 'bold' })
  })

  it('mengekspor nilai sesuai kolom dan null untuk yang kosong', () => {
    const sheet = buildProductSheet([row], true)
    const keys = columnsFor(true).map((c) => c.key)
    const get = (k: string) => sheet[1]?.[keys.indexOf(k)]
    expect(get('sku')).toBe('A-1')
    expect(get('barcode')).toBeNull()
    expect(get('brand')).toBeNull()
    expect(get('max_stock')).toBeNull()
    expect(get('min_stock')).toBe(5)
    expect(get('price_offline')).toBe(25000)
    expect(get('price_tokopedia')).toBeNull()
    expect(get('cost_price')).toBe(12000)
  })

  it('tidak menyertakan harga modal bila tidak berhak (kolom dan nilainya)', () => {
    const sheet = buildProductSheet([row], false)
    const headers = (sheet[0] ?? []).map((c) => (c as { value: string }).value)
    expect(headers).not.toContain('Harga Modal')
    expect(JSON.stringify(sheet)).not.toContain('12000')
  })

  it('nilai bergaya rumus tetap berupa teks biasa (bukan objek Formula)', () => {
    const sheet = buildProductSheet([row], true)
    const keys = columnsFor(true).map((c) => c.key)
    expect(sheet[1]?.[keys.indexOf('description')]).toBe('=HYPERLINK("http://x")')
  })
})
