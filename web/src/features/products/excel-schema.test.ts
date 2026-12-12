import { describe, expect, it } from 'vitest'
import { EXCEL_COLUMNS, mapSheetToImport, normalizeHeader, translateImportErrors } from './excel-schema'

describe('normalizeHeader', () => {
  it('menyamakan huruf besar/kecil, spasi, dan tanda baca', () => {
    expect(normalizeHeader('Nama Barang')).toBe('namabarang')
    expect(normalizeHeader(' price_offline ')).toBe('priceoffline')
    expect(normalizeHeader(null)).toBe('')
  })
})

describe('EXCEL_COLUMNS', () => {
  it('kunci unik dan judul unik', () => {
    expect(new Set(EXCEL_COLUMNS.map((c) => c.key)).size).toBe(EXCEL_COLUMNS.length)
    expect(new Set(EXCEL_COLUMNS.map((c) => normalizeHeader(c.header))).size).toBe(EXCEL_COLUMNS.length)
  })
})

describe('mapSheetToImport', () => {
  const header = ['SKU', 'Nama Barang', 'Barcode', 'Harga Toko', 'Stok Minimum', 'Kolom Aneh']

  it('memetakan baris, mengabaikan kolom asing, dan mengabaikan sel kosong', () => {
    const r = mapSheetToImport([header, ['abc-1', 'Kabel USB', 899123, 15000, '', 'x']])
    expect(r.rows).toEqual([{ sku: 'abc-1', name: 'Kabel USB', barcode: '899123', price_offline: '15000' }])
    expect(r.sourceRows).toEqual([2])
    expect(r.ignoredHeaders).toEqual(['Kolom Aneh'])
    expect(r.missingRequired).toEqual([])
  })

  it('menormalkan angka format Indonesia pada kolom angka saja', () => {
    const r = mapSheetToImport([header, ['A', 'B', '000123', '1.500.000', '12,5', '']])
    expect(r.rows[0]).toMatchObject({ barcode: '000123', price_offline: '1500000', min_stock: '12.5' })
  })

  it('mempertahankan nilai bukan-angka agar database yang melaporkannya', () => {
    const r = mapSheetToImport([header, ['A', 'B', '', 'abc', '', '']])
    expect(r.rows[0]?.price_offline).toBe('abc')
  })

  it('melewati baris kosong tetapi mempertahankan nomor baris Excel asli', () => {
    const r = mapSheetToImport([header, ['A', 'Satu'], [], [null, null], ['B', 'Dua']])
    expect(r.rows.map((x) => x.sku)).toEqual(['A', 'B'])
    expect(r.sourceRows).toEqual([2, 5])
  })

  it('mengenali judul kolom berupa kunci teknis dan sinonim', () => {
    const r = mapSheetToImport([['sku', 'nama', 'harga_jual'], ['A', 'B', 100]])
    expect(r.rows[0]).toEqual({ sku: 'A', name: 'B', price_offline: '100' })
  })

  it('melaporkan kolom wajib yang hilang dan tidak membaca baris', () => {
    const r = mapSheetToImport([['Nama Barang', 'Harga Toko'], ['B', 1]])
    expect(r.missingRequired).toEqual(['SKU'])
    expect(r.rows).toEqual([])
  })

  it('mengabaikan kolom Harga Modal bila pengguna tidak boleh melihat harga modal', () => {
    const sheet = [['SKU', 'Nama Barang', 'Harga Modal'], ['A', 'B', 500]]
    expect(mapSheetToImport(sheet, true).rows[0]).toMatchObject({ cost_price: '500' })
    const hidden = mapSheetToImport(sheet, false)
    expect(hidden.rows[0]).toEqual({ sku: 'A', name: 'B' })
    expect(hidden.ignoredHeaders).toEqual(['Harga Modal'])
  })

  it('berkas hanya berisi judul menghasilkan nol baris', () => {
    expect(mapSheetToImport([header]).rows).toEqual([])
    expect(mapSheetToImport([]).missingRequired).toEqual(['SKU', 'Nama Barang'])
  })

  it('tanggal dan nilai boolean tidak merusak pembacaan', () => {
    const r = mapSheetToImport([['SKU', 'Nama Barang', 'Deskripsi'], ['A', 'B', new Date()], ['C', 'D', true]])
    expect(r.rows[0]).toEqual({ sku: 'A', name: 'B' })
    expect(r.rows[1]).toMatchObject({ description: 'true' })
  })
})

describe('translateImportErrors', () => {
  it('menerjemahkan nomor baris RPC ke nomor baris Excel', () => {
    // Dikirim 3 baris dari Excel baris 2, 5, 9. RPC melaporkan row = indeks + 1 (2,3,4).
    const out = translateImportErrors(
      [
        { row: 2, sku: 'A', messages: ['x'] },
        { row: 4, sku: 'C', messages: ['y', 'z'] },
      ],
      [2, 5, 9],
    )
    expect(out).toEqual([
      { row: 2, sku: 'A', messages: ['x'] },
      { row: 9, sku: 'C', messages: ['y', 'z'] },
    ])
  })

  it('bersikap defensif untuk nomor di luar jangkauan dan pesan hilang', () => {
    expect(translateImportErrors([{ row: 50 }], [2])).toEqual([{ row: 50, sku: '', messages: [] }])
  })
})
