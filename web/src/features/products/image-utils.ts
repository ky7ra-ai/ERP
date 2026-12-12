import { IMAGE_MAX_BYTES, IMAGE_TYPES } from '@/features/products/types'

/** Pesan galat untuk berkas gambar yang tidak boleh diunggah; null bila valid. */
export function validateImageFile(file: { name: string; type: string; size: number }): string | null {
  if (!(file.type in IMAGE_TYPES)) return `${file.name}: hanya JPG, PNG, atau WebP.`
  if (file.size <= 0) return `${file.name}: berkas kosong.`
  if (file.size > IMAGE_MAX_BYTES) return `${file.name}: ukuran maksimal ${IMAGE_MAX_BYTES / 1024 / 1024} MB.`
  return null
}

/**
 * Path penyimpanan wajib `<company_id>/<product_id>/<nama>`: kebijakan Storage dan constraint tabel
 * product_images memeriksa awalan perusahaan. Ekstensi diturunkan dari tipe MIME, bukan dari nama berkas.
 */
export function buildImagePath(companyId: string, productId: string, mime: string, uniqueId: string): string {
  const ext = IMAGE_TYPES[mime]
  if (!ext) throw new Error('Tipe gambar tidak didukung.')
  return `${companyId}/${productId}/${uniqueId}.${ext}`
}
