import { describe, expect, it } from 'vitest'
import { buildImagePath, validateImageFile } from './image-utils'

describe('validateImageFile', () => {
  const ok = { name: 'a.jpg', type: 'image/jpeg', size: 1000 }

  it('menerima JPG, PNG, WebP dalam batas ukuran', () => {
    expect(validateImageFile(ok)).toBeNull()
    expect(validateImageFile({ ...ok, type: 'image/png' })).toBeNull()
    expect(validateImageFile({ ...ok, type: 'image/webp' })).toBeNull()
    expect(validateImageFile({ ...ok, size: 2 * 1024 * 1024 })).toBeNull()
  })

  it('menolak tipe lain (termasuk SVG dan GIF)', () => {
    expect(validateImageFile({ ...ok, type: 'image/svg+xml' })).toMatch(/hanya JPG, PNG, atau WebP/)
    expect(validateImageFile({ ...ok, type: 'image/gif' })).toMatch(/hanya/)
    expect(validateImageFile({ ...ok, type: '' })).toMatch(/hanya/)
    expect(validateImageFile({ ...ok, type: 'application/pdf' })).toMatch(/hanya/)
  })

  it('menolak berkas kosong atau lebih dari 2 MB', () => {
    expect(validateImageFile({ ...ok, size: 0 })).toMatch(/kosong/)
    expect(validateImageFile({ ...ok, size: 2 * 1024 * 1024 + 1 })).toMatch(/maksimal 2 MB/)
  })
})

describe('buildImagePath', () => {
  it('memakai awalan perusahaan/produk dan ekstensi dari tipe MIME', () => {
    expect(buildImagePath('c1', 'p1', 'image/jpeg', 'u')).toBe('c1/p1/u.jpg')
    expect(buildImagePath('c1', 'p1', 'image/webp', 'u')).toBe('c1/p1/u.webp')
  })

  it('tidak mempercayai nama berkas: tipe tak dikenal ditolak', () => {
    expect(() => buildImagePath('c1', 'p1', 'text/html', 'u')).toThrow()
  })
})
