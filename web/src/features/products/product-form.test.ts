import { describe, expect, it } from 'vitest'
import {
  buildProductRow,
  diffPrices,
  diffUnits,
  emptyFormValues,
  formValuesFromDetail,
  productEditSchema,
  productSchema,
  type ProductFormValues,
} from './product-form'
import type { ProductDetail } from './queries'

function valid(over: Partial<ProductFormValues> = {}): ProductFormValues {
  return { ...emptyFormValues({ baseUnitId: 'u-pcs' }), sku: 'abc-1', name: 'Kabel', ...over }
}
const issues = (v: ProductFormValues) => {
  const r = productSchema.safeParse(v)
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
}

describe('productSchema', () => {
  it('menerima isian minimal dan menormalkan SKU menjadi huruf besar', () => {
    const r = productSchema.safeParse(valid())
    expect(r.success).toBe(true)
    if (r.success) expect(r.data.sku).toBe('ABC-1')
  })

  it('SKU boleh kosong saat membuat (otomatis) tetapi wajib saat mengubah', () => {
    expect(issues(valid({ sku: '' }))).toEqual([])
    const r = productEditSchema.safeParse(valid({ sku: '' }))
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues.map((i) => i.path.join('.'))).toContain('sku')
    expect(productEditSchema.safeParse(valid({ sku: 'abc-1' })).success).toBe(true)
  })

  it('menolak nama/satuan kosong dan SKU berkarakter terlarang', () => {
    expect(issues(valid({ sku: 'A B' })).join()).toMatch(/sku/)
    expect(issues(valid({ sku: 'A;DROP' })).join()).toMatch(/sku/)
    expect(issues(valid({ name: '  ' })).join()).toMatch(/name/)
    expect(issues(valid({ baseUnitId: '' })).join()).toMatch(/baseUnitId/)
  })

  it('memeriksa barcode', () => {
    expect(issues(valid({ barcode: '899 123' })).join()).toMatch(/barcode/)
    expect(issues(valid({ barcode: '8991234567890' }))).toEqual([])
  })

  it('memeriksa stok: tidak negatif, maksimum ≥ minimum, format Indonesia diterima', () => {
    expect(issues(valid({ minStock: '-1' })).join()).toMatch(/minStock/)
    expect(issues(valid({ minStock: 'abc' })).join()).toMatch(/minStock/)
    expect(issues(valid({ minStock: '10', maxStock: '5' })).join()).toMatch(/maxStock/)
    expect(issues(valid({ minStock: '1,5', maxStock: '1.000' }))).toEqual([])
  })

  it('memeriksa harga tidak negatif dan harus angka', () => {
    expect(issues(valid({ priceOffline: '-5' })).join()).toMatch(/priceOffline/)
    expect(issues(valid({ cost: 'x' })).join()).toMatch(/cost/)
    expect(issues(valid({ priceShopee: '1.500.000' }))).toEqual([])
  })

  it('lokasi rak butuh gudang', () => {
    expect(issues(valid({ locationId: 'l1', warehouseId: '' })).join()).toMatch(/locationId/)
    expect(issues(valid({ locationId: 'l1', warehouseId: 'w1' }))).toEqual([])
  })

  it('memeriksa satuan alternatif: wajib, bukan satuan dasar, tidak ganda, faktor > 0', () => {
    const alt = (o: Partial<ProductFormValues['altUnits'][number]>) => ({ rowId: '', unitId: 'u-box', factor: '12', barcode: '', ...o })
    expect(issues(valid({ altUnits: [alt({})] }))).toEqual([])
    expect(issues(valid({ altUnits: [alt({ unitId: '' })] })).join()).toMatch(/altUnits.0.unitId/)
    expect(issues(valid({ altUnits: [alt({ unitId: 'u-pcs' })] })).join()).toMatch(/sama dengan satuan dasar/)
    expect(issues(valid({ altUnits: [alt({}), alt({})] })).join()).toMatch(/altUnits.1.unitId.*sudah ditambahkan/)
    expect(issues(valid({ altUnits: [alt({ factor: '0' })] })).join()).toMatch(/altUnits.0.factor/)
    expect(issues(valid({ altUnits: [alt({ factor: '' })] })).join()).toMatch(/altUnits.0.factor/)
  })

  it('mendeteksi barcode ganda antar satuan dan dengan barcode utama', () => {
    const alt = (u: string, b: string) => ({ rowId: '', unitId: u, factor: '2', barcode: b })
    expect(issues(valid({ altUnits: [alt('u1', 'X1'), alt('u2', 'x1')] })).join()).toMatch(/altUnits.1.barcode/)
    expect(issues(valid({ barcode: 'ABC', altUnits: [alt('u1', 'abc')] })).join()).toMatch(/altUnits.0.barcode/)
  })
})

describe('buildProductRow', () => {
  it('produk baru tanpa SKU tidak mengirim kolom sku (dibuat database)', () => {
    const row = buildProductRow(valid({ sku: '  ' }), 'create')
    expect('sku' in row).toBe(false)
  })

  it('mengubah produk selalu mengirim SKU', () => {
    expect(buildProductRow(valid({ sku: 'x-1' }), 'edit').sku).toBe('X-1')
  })

  it('mengubah teks kosong menjadi null dan memangkas nilai', () => {
    const row = buildProductRow(valid({ sku: ' abc-1 ', barcode: '', description: ' ', minStock: '' }), 'create')
    expect(row).toMatchObject({
      sku: 'ABC-1',
      name: 'Kabel',
      barcode: null,
      description: null,
      category_id: null,
      min_stock: 0,
      max_stock: null,
      default_warehouse_id: null,
      default_location_id: null,
      main_supplier_id: null,
      base_unit_id: 'u-pcs',
    })
  })

  it('tidak menyertakan satuan dasar saat mengubah (tidak boleh diubah)', () => {
    expect('base_unit_id' in buildProductRow(valid(), 'edit')).toBe(false)
  })

  it('mengurai angka Indonesia dan mengosongkan lokasi bila gudang kosong', () => {
    const row = buildProductRow(valid({ minStock: '1,5', maxStock: '1.000', warehouseId: '', locationId: 'l1' }), 'edit')
    expect(row).toMatchObject({ min_stock: 1.5, max_stock: 1000, default_location_id: null })
  })
})

describe('diffPrices', () => {
  const initial = { prices: { offline: 100, shopee: 110 }, cost: 50 }

  it('hanya memuat kanal yang berubah', () => {
    const d = diffPrices(valid({ priceOffline: '100', priceShopee: '120', priceTokopedia: '130' }), initial, true)
    expect(d.prices).toEqual({ shopee: 120, tokopedia: 130 })
    expect(d.changed).toBe(true)
  })

  it('tidak ada perubahan → changed=false', () => {
    const d = diffPrices(valid({ priceOffline: '100', priceShopee: '110', cost: '50' }), initial, true)
    expect(d).toEqual({ prices: {}, cost: undefined, changed: false })
  })

  it('mengosongkan kolom dianggap tidak diubah (RPC tidak menghapus harga)', () => {
    expect(diffPrices(valid({ priceOffline: '' }), initial, true).changed).toBe(false)
  })

  it('harga modal diabaikan bila tidak berhak', () => {
    expect(diffPrices(valid({ cost: '999' }), initial, false).cost).toBeUndefined()
    expect(diffPrices(valid({ cost: '999' }), initial, true).cost).toBe(999)
  })

  it('produk baru: semua nilai terisi dianggap perubahan', () => {
    const d = diffPrices(valid({ priceOffline: '25.000', cost: '12000' }), { prices: {}, cost: null }, true)
    expect(d).toEqual({ prices: { offline: 25000 }, cost: 12000, changed: true })
  })
})

describe('diffUnits', () => {
  const existing: ProductDetail['units'] = [
    { id: 'r1', unit_id: 'box', factor_to_base: 12, barcode: null },
    { id: 'r2', unit_id: 'dus', factor_to_base: 100, barcode: 'B2' },
  ]

  it('memisahkan tambah, ubah, dan hapus', () => {
    const d = diffUnits(
      [
        { rowId: 'r1', unitId: 'box', factor: '24', barcode: '' }, // ubah faktor
        { rowId: '', unitId: 'lusin', factor: '12', barcode: 'L1' }, // baru
        // r2 dihapus
      ],
      existing,
    )
    expect(d.update).toEqual([{ id: 'r1', unit_id: 'box', factor_to_base: 24, barcode: null }])
    expect(d.insert).toEqual([{ unit_id: 'lusin', factor_to_base: 12, barcode: 'L1' }])
    expect(d.deleteIds).toEqual(['r2'])
  })

  it('tanpa perubahan menghasilkan diff kosong', () => {
    const d = diffUnits(
      [
        { rowId: 'r1', unitId: 'box', factor: '12', barcode: '' },
        { rowId: 'r2', unitId: 'dus', factor: '100', barcode: 'B2' },
      ],
      existing,
    )
    expect(d).toEqual({ insert: [], update: [], deleteIds: [] })
  })
})

describe('formValuesFromDetail', () => {
  it('memetakan detail ke nilai formulir dengan koma desimal', () => {
    const detail: ProductDetail = {
      product: {
        id: 'p',
        sku: 'A',
        barcode: null,
        name: 'N',
        description: null,
        status: 'active',
        category_id: null,
        brand_id: 'b1',
        base_unit_id: 'u',
        min_stock: 1.5,
        max_stock: null,
        default_warehouse_id: 'w',
        default_location_id: null,
        main_supplier_id: null,
        archived_at: null,
      },
      units: [{ id: 'r1', unit_id: 'box', factor_to_base: 12, barcode: 'X' }],
      prices: { offline: 2500.5 },
      cost: null,
      images: [],
    }
    const v = formValuesFromDetail(detail)
    expect(v).toMatchObject({
      sku: 'A',
      barcode: '',
      brandId: 'b1',
      minStock: '1,5',
      maxStock: '',
      priceOffline: '2500,5',
      priceShopee: '',
      cost: '',
      altUnits: [{ rowId: 'r1', unitId: 'box', factor: '12', barcode: 'X' }],
    })
    expect(productSchema.safeParse(v).success).toBe(true)
  })
})
