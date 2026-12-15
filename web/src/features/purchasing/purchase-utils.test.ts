import { describe, expect, it } from 'vitest'
import {
  buildPurchaseLines,
  buildReturnLines,
  calcLine,
  computeTotals,
  daysBetween,
  dueInfo,
  estimateReturnValue,
  parsePurchaseResult,
  parseReturnResult,
  remainingReturnable,
  round2,
  validatePurchase,
  validateReturn,
  type PurchaseForm,
  type PurchaseLineDraft,
} from '@/features/purchasing/purchase-utils'

function line(over: Partial<PurchaseLineDraft> = {}): PurchaseLineDraft {
  return {
    key: 'k1',
    productId: 'p1',
    productLabel: 'Produk · SKU',
    baseUnitId: 'u1',
    unitId: 'u1',
    quantity: '1',
    unitPrice: '1000',
    discount: '',
    note: '',
    ...over,
  }
}

function form(over: Partial<PurchaseForm> = {}): PurchaseForm {
  return {
    supplierId: 's1',
    warehouseId: 'w1',
    purchaseDate: '2026-12-15',
    paymentType: 'cash',
    dueDate: '',
    supplierInvoiceNo: '',
    headerDiscount: '',
    otherCost: '',
    paidAmount: '',
    payMethod: 'cash',
    notes: '',
    lines: [line()],
    ...over,
  }
}

describe('round2', () => {
  it('membulatkan setengah menjauhi nol', () => {
    expect(round2(15759.495)).toBe(15759.5)
    expect(round2(1.005)).toBe(1.01)
    expect(round2(-2.675)).toBe(-2.68)
    expect(round2(10)).toBe(10)
  })
})

describe('calcLine', () => {
  it('menghitung harga × jumlah − diskon', () => {
    expect(calcLine(line({ quantity: '10', unitPrice: '1.000', discount: '500' }))).toEqual({ qty: 10, price: 1000, discount: 500, total: 9500 })
    expect(calcLine(line({ quantity: '2,5', unitPrice: '1000' }))?.total).toBe(2500)
  })
  it('null untuk isian tak valid', () => {
    expect(calcLine(line({ quantity: '' }))).toBeNull()
    expect(calcLine(line({ quantity: '0' }))).toBeNull()
    expect(calcLine(line({ unitPrice: 'abc' }))).toBeNull()
    expect(calcLine(line({ quantity: '1', unitPrice: '100', discount: '200' }))).toBeNull()
  })
})

describe('computeTotals — sama dengan hasil uji database', () => {
  it('membagi diskon header dan biaya lain sebanding nilai baris', () => {
    const lines = [
      line({ key: 'a', quantity: '2', unitPrice: '15000' }), // 30.000
      line({ key: 'b', quantity: '10', unitPrice: '1000', discount: '500' }), // 9.500
    ]
    const t = computeTotals(lines, 1000, 3000)
    expect(t.subtotal).toBe(39500)
    expect(t.total).toBe(41500)
    expect(t.allocation).toEqual([1518.99, 481.01])
    expect(t.landed).toEqual([31518.99, 9981.01])
  })
  it('sisa pembulatan masuk ke baris terbesar sehingga jumlah persis', () => {
    const lines = [line({ key: 'a', unitPrice: '100' }), line({ key: 'b', unitPrice: '100' }), line({ key: 'c', unitPrice: '100' })]
    const t = computeTotals(lines, 0, 100)
    expect(t.allocation.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 10)
    expect(t.total).toBe(400)
    expect(t.landed.reduce((a, b) => a + b, 0)).toBeCloseTo(400, 10)
  })
  it('tanpa diskon/biaya, alokasi nol', () => {
    const t = computeTotals([line()], 0, 0)
    expect(t.allocation).toEqual([0])
    expect(t.total).toBe(1000)
  })
  it('baris tak valid dihitung 0', () => {
    expect(computeTotals([line({ quantity: '' })], 0, 0).subtotal).toBe(0)
  })
})

describe('validatePurchase', () => {
  it('faktur tunai valid', () => {
    expect(validatePurchase(form(), '2026-12-15').ok).toBe(true)
  })
  it('wajib supplier, gudang, dan barang', () => {
    const v = validatePurchase(form({ supplierId: '', warehouseId: '', lines: [] }), '2026-12-15')
    expect(v.ok).toBe(false)
    expect(v.fields.supplier).toBeDefined()
    expect(v.fields.warehouse).toBeDefined()
    expect(v.fields.lines).toBeDefined()
  })
  it('menolak tanggal masa depan', () => {
    expect(validatePurchase(form({ purchaseDate: '2026-12-16' }), '2026-12-15').fields.date).toBeDefined()
  })
  it('galat per baris', () => {
    const v = validatePurchase(form({ lines: [line({ key: 'x', quantity: '0', unitPrice: '' })] }), '2026-12-15')
    expect(v.lineErrors.x?.quantity).toBeDefined()
    expect(v.lineErrors.x?.unitPrice).toBeDefined()
  })
  it('diskon baris melebihi nilai ditolak', () => {
    const v = validatePurchase(form({ lines: [line({ key: 'x', quantity: '1', unitPrice: '100', discount: '200' })] }), '2026-12-15')
    expect(v.lineErrors.x?.discount).toBeDefined()
  })
  it('diskon header melebihi subtotal ditolak', () => {
    expect(validatePurchase(form({ headerDiscount: '5000' }), '2026-12-15').fields.discount).toBeDefined()
  })
  it('tunai wajib metode bayar', () => {
    expect(validatePurchase(form({ payMethod: '' }), '2026-12-15').fields.method).toBeDefined()
  })
  it('kredit tanpa uang muka tidak perlu metode', () => {
    expect(validatePurchase(form({ paymentType: 'credit', payMethod: '', paidAmount: '' }), '2026-12-15').ok).toBe(true)
  })
  it('kredit dengan uang muka wajib metode & tidak melebihi total', () => {
    expect(validatePurchase(form({ paymentType: 'credit', payMethod: '', paidAmount: '500' }), '2026-12-15').fields.method).toBeDefined()
    expect(validatePurchase(form({ paymentType: 'credit', paidAmount: '2000' }), '2026-12-15').fields.paid).toBeDefined()
  })
  it('jatuh tempo sebelum tanggal pembelian ditolak', () => {
    expect(validatePurchase(form({ paymentType: 'credit', dueDate: '2026-12-01' }), '2026-12-15').fields.due).toBeDefined()
  })
})

describe('buildPurchaseLines', () => {
  it('menyusun JSON untuk RPC', () => {
    const out = buildPurchaseLines([line({ unitId: '', quantity: '2,5', unitPrice: '1.500', discount: '100', note: ' x ' })])
    expect(out).toEqual([{ product_id: 'p1', unit_id: 'u1', quantity: 2.5, unit_price: 1500, discount: 100, note: 'x' }])
  })
  it('tanpa diskon/catatan tidak mengirim kuncinya', () => {
    expect(buildPurchaseLines([line()])).toEqual([{ product_id: 'p1', unit_id: 'u1', quantity: 1, unit_price: 1000 }])
  })
})

describe('parse hasil RPC', () => {
  it('parsePurchaseResult', () => {
    expect(parsePurchaseResult({ purchase_id: 'a', doc_number: 'PUR/1', total: '100.00', paid: 40, balance_due: 60 })).toEqual({
      purchaseId: 'a',
      docNumber: 'PUR/1',
      total: 100,
      paid: 40,
      balanceDue: 60,
    })
    expect(parsePurchaseResult(null).purchaseId).toBeNull()
  })
  it('parseReturnResult', () => {
    expect(parseReturnResult({ return_id: 'r', doc_number: 'PRT/1', total: 15759.5 })).toEqual({ returnId: 'r', docNumber: 'PRT/1', total: 15759.5 })
    expect(parseReturnResult('x').total).toBe(0)
  })
})

describe('dueInfo', () => {
  const today = '2026-12-15'
  it('lunas / lebih bayar', () => {
    expect(dueInfo(0, null, today).status).toBe('paid')
    expect(dueInfo(-5, null, today).status).toBe('overpaid')
  })
  it('terlambat', () => {
    const i = dueInfo(1000, '2026-12-10', today)
    expect(i.status).toBe('overdue')
    expect(i.label).toBe('Terlambat 5 hari')
    expect(i.tone).toBe('red')
  })
  it('jatuh tempo hari ini dan dalam 7 hari', () => {
    expect(dueInfo(1000, '2026-12-15', today).label).toBe('Jatuh tempo hari ini')
    expect(dueInfo(1000, '2026-12-20', today).label).toBe('Jatuh tempo 5 hari lagi')
  })
  it('belum lunas biasa', () => {
    expect(dueInfo(1000, '2027-01-30', today).status).toBe('open')
    expect(dueInfo(1000, null, today).status).toBe('open')
  })
  it('daysBetween', () => {
    expect(daysBetween('2026-12-15', '2026-12-29')).toBe(14)
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
  })
})

describe('retur', () => {
  it('remainingReturnable dalam satuan baris', () => {
    expect(remainingReturnable(24, 12, 12)).toBe(1)
    expect(remainingReturnable(10, 5, 1)).toBe(5)
    expect(remainingReturnable(10, 0, 0)).toBe(0)
  })
  const lines = [
    { id: 'a', remaining: 2 },
    { id: 'b', remaining: 5 },
  ]
  it('wajib isi minimal satu baris dan alasan', () => {
    expect(validateReturn([{ lineId: 'a', quantity: '', note: '' }], lines, 'rusak').message).toMatch(/minimal/)
    expect(validateReturn([{ lineId: 'a', quantity: '1', note: '' }], lines, ' ').message).toMatch(/Alasan/)
  })
  it('menolak melebihi sisa', () => {
    const v = validateReturn([{ lineId: 'a', quantity: '3', note: '' }], lines, 'rusak')
    expect(v.ok).toBe(false)
    expect(v.errors.a).toBeDefined()
  })
  it('valid', () => {
    expect(validateReturn([{ lineId: 'a', quantity: '2', note: '' }, { lineId: 'b', quantity: '', note: '' }], lines, 'rusak').ok).toBe(true)
  })
  it('buildReturnLines hanya baris terisi', () => {
    expect(buildReturnLines([{ lineId: 'a', quantity: '1,5', note: ' cacat ' }, { lineId: 'b', quantity: '', note: '' }])).toEqual([
      { purchase_line_id: 'a', quantity: 1.5, note: 'cacat' },
    ])
  })
  it('estimateReturnValue mengikuti aturan database', () => {
    // 2 BOX, landed 31518,99: retur 1 BOX = 15759,50 (pembulatan), lalu sisa penuh = 15759,49
    expect(estimateReturnValue(1, 2, 31518.99, 0, 2)).toBe(15759.5)
    expect(estimateReturnValue(1, 1, 31518.99, 15759.5, 2)).toBe(15759.49)
    expect(estimateReturnValue(0, 2, 100, 0, 2)).toBe(0)
  })
})
