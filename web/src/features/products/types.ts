export const PRICE_CHANNELS = [
  { key: 'offline', label: 'Harga toko' },
  { key: 'shopee', label: 'Harga Shopee' },
  { key: 'tokopedia', label: 'Harga Tokopedia' },
] as const

export type PriceChannel = (typeof PRICE_CHANNELS)[number]['key']

export type ProductStatusFilter = 'active' | 'archived' | 'all'

export interface ProductFilters {
  search: string
  status: ProductStatusFilter
  categoryId: string
  brandId: string
  page: number
}

export interface ProductListRow {
  id: string
  sku: string
  name: string
  barcode: string | null
  status: string
  minStock: number
  maxStock: number | null
  description: string | null
  unitCode: string | null
  category: string | null
  brand: string | null
  prices: Partial<Record<PriceChannel, number>>
  /** null = tidak berhak melihat / belum diisi. */
  cost: number | null
}

export const IMAGE_BUCKET = 'product-images'
export const IMAGE_MAX_BYTES = 2 * 1024 * 1024
export const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}
