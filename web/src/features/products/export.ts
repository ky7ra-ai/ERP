import type { SheetData } from 'write-excel-file/browser'
import { EXCEL_COLUMNS, type ExcelColumn } from '@/features/products/excel-schema'
import { fetchProductPage, type ListQueryArgs } from '@/features/products/queries'
import type { ProductListRow } from '@/features/products/types'

const CHUNK = 1000
/** Batas pengaman agar ekspor tidak menggantung pada katalog sangat besar. */
export const EXPORT_MAX_ROWS = 20000

function jakartaStamp(): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()) // YYYY-MM-DD
  return parts.replaceAll('-', '')
}

export function columnsFor(canViewCost: boolean): ExcelColumn[] {
  return EXCEL_COLUMNS.filter((c) => !c.costOnly || canViewCost)
}

function valueFor(row: ProductListRow, key: string): string | number | null {
  switch (key) {
    case 'sku':
      return row.sku
    case 'name':
      return row.name
    case 'barcode':
      return row.barcode
    case 'category':
      return row.category
    case 'brand':
      return row.brand
    case 'unit':
      return row.unitCode
    case 'description':
      return row.description
    case 'min_stock':
      return row.minStock
    case 'max_stock':
      return row.maxStock
    case 'cost_price':
      return row.cost
    case 'price_offline':
      return row.prices.offline ?? null
    case 'price_shopee':
      return row.prices.shopee ?? null
    case 'price_tokopedia':
      return row.prices.tokopedia ?? null
    default:
      return null
  }
}

/** Menyusun data lembar kerja (judul tebal + baris data). Murni, dapat diuji. */
export function buildProductSheet(rows: ProductListRow[], canViewCost: boolean): SheetData {
  const cols = columnsFor(canViewCost)
  const header = cols.map((c) => ({ value: c.header, fontWeight: 'bold' as const }))
  const body = rows.map((r) =>
    cols.map((c) => {
      const v = valueFor(r, c.key)
      return v === null || v === '' ? null : v
    }),
  )
  return [header, ...body]
}

function widths(canViewCost: boolean) {
  return columnsFor(canViewCost).map((c) => ({ width: c.width }))
}

/** Mengambil seluruh produk sesuai filter (per 1000 baris) lalu mengunduh berkas .xlsx. */
export async function exportProducts(
  args: ListQueryArgs,
  canViewCost: boolean,
  onProgress?: (done: number) => void,
): Promise<{ count: number; truncated: boolean }> {
  const all: ProductListRow[] = []
  let truncated = false
  for (let from = 0; ; from += CHUNK) {
    const { rows } = await fetchProductPage(args, [from, from + CHUNK - 1])
    all.push(...rows)
    onProgress?.(all.length)
    if (rows.length < CHUNK) break
    if (all.length >= EXPORT_MAX_ROWS) {
      truncated = true
      break
    }
  }
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  await writeXlsxFile(buildProductSheet(all, canViewCost), {
    sheet: 'Produk',
    columns: widths(canViewCost),
    stickyRowsCount: 1,
  }).toFile(`produk-${jakartaStamp()}.xlsx`)
  return { count: all.length, truncated }
}

/** Templat impor: judul kolom + dua contoh baris. */
export async function downloadImportTemplate(canViewCost: boolean): Promise<void> {
  const cols = columnsFor(canViewCost)
  const example: Record<string, string | number> = {
    sku: 'KBL-USB-C-1M',
    name: 'Kabel USB-C 1 meter',
    barcode: '8991234567890',
    category: 'Kabel',
    brand: 'Contoh',
    unit: 'PCS',
    description: 'Kabel data & pengisian',
    min_stock: 5,
    max_stock: 100,
    cost_price: 12000,
    price_offline: 25000,
    price_shopee: 27000,
    price_tokopedia: 27000,
  }
  const header = cols.map((c) => ({ value: c.header, fontWeight: 'bold' as const }))
  const row = cols.map((c) => example[c.key] ?? null)
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  await writeXlsxFile([header, row], {
    sheet: 'Produk',
    columns: widths(canViewCost),
    stickyRowsCount: 1,
  }).toFile('templat-impor-produk.xlsx')
}
