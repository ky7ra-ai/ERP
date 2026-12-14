import { describe, expect, it } from 'vitest'
import {
  buildLinesPayload,
  countDiff,
  formatSignedQty,
  movementLabel,
  newIdempotencyKey,
  parseQty,
  reasonRequired,
  stockLevel,
  takesCost,
  validateLines,
  type LineDraft,
} from '@/features/stock/stock-utils'

function line(over: Partial<LineDraft> = {}): LineDraft {
  return {
    key: 'k1',
    productId: 'p1',
    productLabel: 'SKU-000001 · Kabel',
    baseUnitId: 'u1',
    unitId: 'u1',
    quantity: '2',
    unitCost: '',
    note: '',
    ...over,
  }
}

describe('parseQty', () => {
  it('membaca koma desimal dan angka biasa', () => {
    expect(parseQty('1,5')).toBe(1.5)
    expect(parseQty('12')).toBe(12)
    expect(parseQty(' ')).toBeNull()
    expect(parseQty('abc')).toBeNull()
  })
})

describe('aturan jenis dokumen', () => {
  it('alasan wajib untuk keluar & penyesuaian saja', () => {
    expect(reasonRequired('issue')).toBe(true)
    expect(reasonRequired('adjustment')).toBe(true)
    expect(reasonRequired('receipt')).toBe(false)
    expect(reasonRequired('opening')).toBe(false)
  })
  it('harga modal hanya untuk penambahan stok', () => {
    expect(takesCost('receipt')).toBe(true)
    expect(takesCost('opening')).toBe(true)
    expect(takesCost('issue')).toBe(false)
    expect(takesCost('adjustment')).toBe(false)
  })
})

describe('validateLines', () => {
  it('menolak dokumen kosong', () => {
    const r = validateLines('receipt', [])
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/minimal satu/i)
  })
  it('menerima baris valid', () => {
    expect(validateLines('receipt', [line()]).ok).toBe(true)
  })
  it('menolak jumlah kosong, 0, dan negatif (selain penyesuaian)', () => {
    expect(validateLines('receipt', [line({ quantity: '' })]).errors.k1?.quantity).toBeDefined()
    expect(validateLines('issue', [line({ quantity: '0' })]).errors.k1?.quantity).toBeDefined()
    expect(validateLines('issue', [line({ quantity: '-1' })]).errors.k1?.quantity).toBeDefined()
  })
  it('penyesuaian boleh negatif tetapi tidak 0', () => {
    expect(validateLines('adjustment', [line({ quantity: '-3' })]).ok).toBe(true)
    expect(validateLines('adjustment', [line({ quantity: '0' })]).ok).toBe(false)
  })
  it('menolak barang belum dipilih', () => {
    expect(validateLines('receipt', [line({ productId: '' })]).errors.k1?.product).toBeDefined()
  })
  it('saldo awal menolak barang ganda', () => {
    const r = validateLines('opening', [line({ key: 'a' }), line({ key: 'b' })])
    expect(r.ok).toBe(false)
    expect(r.errors.b?.product).toBeDefined()
    expect(r.errors.a).toBeUndefined()
  })
  it('stok masuk mengizinkan barang yang sama di dua baris', () => {
    expect(validateLines('receipt', [line({ key: 'a' }), line({ key: 'b' })]).ok).toBe(true)
  })
  it('memeriksa harga modal bila diisi', () => {
    expect(validateLines('receipt', [line({ unitCost: 'x' })]).errors.k1?.unitCost).toBeDefined()
    expect(validateLines('receipt', [line({ unitCost: '-5' })]).errors.k1?.unitCost).toBeDefined()
    expect(validateLines('receipt', [line({ unitCost: '1.500' })]).ok).toBe(true)
  })
  it('mengabaikan harga modal pada stok keluar', () => {
    expect(validateLines('issue', [line({ unitCost: 'x' })]).ok).toBe(true)
  })
  it('membatasi 500 baris', () => {
    const many = Array.from({ length: 501 }, (_, i) => line({ key: `k${i}` }))
    expect(validateLines('receipt', many).ok).toBe(false)
  })
})

describe('buildLinesPayload', () => {
  it('memakai satuan dasar bila satuan kosong dan mengurai angka', () => {
    const p = buildLinesPayload('receipt', [line({ unitId: '', quantity: '2,5', unitCost: '1.500', note: ' rak A ' })])
    expect(p).toEqual([{ product_id: 'p1', unit_id: 'u1', quantity: 2.5, unit_cost: 1500, note: 'rak A' }])
  })
  it('tidak mengirim harga modal untuk stok keluar', () => {
    const p = buildLinesPayload('issue', [line({ unitCost: '1000' })])
    expect(p[0]).not.toHaveProperty('unit_cost')
  })
  it('mempertahankan tanda negatif untuk penyesuaian', () => {
    expect(buildLinesPayload('adjustment', [line({ quantity: '-4' })])[0]?.quantity).toBe(-4)
  })
})

describe('stockLevel', () => {
  it('habis, menipis, tersedia', () => {
    expect(stockLevel(0, 5)).toBe('out')
    expect(stockLevel(5, 5)).toBe('low')
    expect(stockLevel(6, 5)).toBe('ok')
    expect(stockLevel(1, 0)).toBe('ok')
  })
})

describe('formatSignedQty', () => {
  const f = (v: number) => String(v)
  it('memberi tanda', () => {
    expect(formatSignedQty(5, f)).toBe('+5')
    expect(formatSignedQty(-3, f)).toBe('−3')
    expect(formatSignedQty(0, f)).toBe('0')
  })
})

describe('countDiff', () => {
  it('selisih terhadap sistem', () => {
    expect(countDiff('18', 20)).toBe(-2)
    expect(countDiff('20,5', 20)).toBe(0.5)
    expect(countDiff('', 20)).toBeNull()
    expect(countDiff('-1', 20)).toBeNull()
    expect(countDiff('x', 20)).toBeNull()
  })
})

describe('movementLabel & idempotency', () => {
  it('label dikenal dan fallback', () => {
    expect(movementLabel('receipt')).toBe('Stok masuk')
    expect(movementLabel('xyz')).toBe('xyz')
  })
  it('kunci idempotensi memenuhi batas panjang server dan unik', () => {
    const a = newIdempotencyKey()
    expect(a.length).toBeGreaterThanOrEqual(8)
    expect(a.length).toBeLessThanOrEqual(200)
    expect(newIdempotencyKey()).not.toBe(a)
  })
})

import { parsePostResult, parseStockSummary } from '@/features/stock/stock-utils'

describe('parseStockSummary', () => {
  it('membaca angka dari JSON server (angka atau teks)', () => {
    const s = parseStockSummary({
      product_count: 3, in_stock_count: '2', out_of_stock: 1, low_stock: 0, total_qty: '23.0000', total_value: 23529.4117,
    })
    expect(s).toEqual({ productCount: 3, inStockCount: 2, outOfStock: 1, lowStock: 0, totalQty: 23, totalValue: 23529.4117 })
  })
  it('nilai null = tidak berhak', () => {
    expect(parseStockSummary({ total_value: null }).totalValue).toBeNull()
  })
  it('bentuk tak terduga → nol, bukan galat', () => {
    expect(parseStockSummary(null).productCount).toBe(0)
    expect(parseStockSummary('x').totalQty).toBe(0)
  })
})

describe('parsePostResult', () => {
  it('membaca dokumen & ringkasan opname', () => {
    expect(parsePostResult({ document_id: 'd1', doc_number: 'SM/2612/00001', line_count: 2, counted: 5, adjusted: 1 })).toEqual({
      documentId: 'd1', docNumber: 'SM/2612/00001', lineCount: 2, counted: 5, adjusted: 1,
    })
  })
  it('opname tanpa selisih tidak punya dokumen', () => {
    expect(parsePostResult({ document_id: null, doc_number: null, line_count: 0 }).documentId).toBeNull()
  })
})

import { toNullableCount } from '@/features/stock/stock-utils'

describe('toNullableCount', () => {
  it('kosong = belum dihitung, angka valid, selainnya invalid', () => {
    expect(toNullableCount('')).toBeNull()
    expect(toNullableCount(' 12,5 ')).toBe(12.5)
    expect(toNullableCount('0')).toBe(0)
    expect(toNullableCount('-1')).toBe('invalid')
    expect(toNullableCount('abc')).toBe('invalid')
  })
})
