import { describe, expect, it } from 'vitest'
import { toUserMessage } from './errors'

describe('toUserMessage', () => {
  it('menerjemahkan pelanggaran unik yang dikenal', () => {
    expect(
      toUserMessage({
        code: '23505',
        message: 'duplicate key value violates unique constraint "products_sku_uk"',
      }),
    ).toBe('SKU sudah dipakai produk lain.')
  })

  it('memberi pesan umum untuk pelanggaran unik yang tidak dikenal', () => {
    expect(
      toUserMessage({ code: '23505', message: 'duplicate key value violates unique constraint "xyz"' }),
    ).toMatch(/Data ganda/)
  })

  it('menampilkan pesan Indonesia buatan trigger database apa adanya', () => {
    expect(
      toUserMessage({ code: '23505', message: 'Barcode 899 sudah dipakai produk/satuan lain' }),
    ).toBe('Barcode 899 sudah dipakai produk/satuan lain')
    expect(
      toUserMessage({ code: '42501', message: 'Tidak dapat menonaktifkan akun sendiri' }),
    ).toBe('Tidak dapat menonaktifkan akun sendiri')
    expect(
      toUserMessage({ code: '23514', message: 'Perusahaan harus memiliki minimal satu OWNER aktif' }),
    ).toBe('Perusahaan harus memiliki minimal satu OWNER aktif')
  })

  it('menyembunyikan pesan teknis RLS dan menggantinya dengan pesan izin', () => {
    expect(
      toUserMessage({
        code: '42501',
        message: 'new row violates row-level security policy for table "products"',
      }),
    ).toBe('Anda tidak berwenang melakukan tindakan ini.')
    expect(toUserMessage({ code: '42501', message: 'permission denied for table products' })).toBe(
      'Anda tidak berwenang melakukan tindakan ini.',
    )
  })

  it('membedakan FK "masih dipakai" dari FK rujukan hilang', () => {
    expect(
      toUserMessage({
        code: '23503',
        message: 'update or delete on table "brands" violates foreign key constraint "x" on table "products"',
        details: 'Key (id)=(1) is still referenced from table "products".',
      }),
    ).toMatch(/masih dipakai/)
    expect(
      toUserMessage({
        code: '23503',
        message: 'insert or update on table "products" violates foreign key constraint "x"',
        details: 'Key is not present in table "brands".',
      }),
    ).toMatch(/rujukan/)
  })

  it('menerjemahkan check constraint yang dikenal', () => {
    expect(
      toUserMessage({
        code: '23514',
        message: 'new row for relation "products" violates check constraint "products_sku_check"',
      }),
    ).toMatch(/SKU hanya boleh/)
  })

  it('menerjemahkan galat autentikasi', () => {
    expect(toUserMessage({ message: 'Invalid login credentials', status: 400 })).toBe(
      'Email atau kata sandi salah.',
    )
    expect(toUserMessage({ message: 'User already registered' })).toMatch(/sudah terdaftar/)
    expect(toUserMessage({ message: 'Email not confirmed' })).toMatch(/belum dikonfirmasi/)
    expect(toUserMessage({ message: 'Password should be at least 6 characters' })).toMatch(
      /Kata sandi terlalu lemah/,
    )
  })

  it('menangani jaringan putus, sesi berakhir, dan batas laju', () => {
    expect(toUserMessage(new TypeError('Failed to fetch'))).toMatch(/koneksi internet/)
    expect(toUserMessage({ message: 'JWT expired', status: 401 })).toMatch(/Sesi Anda berakhir/)
    expect(toUserMessage({ message: 'Invalid API key', status: 401 })).toMatch(/Kunci API aplikasi ditolak/)
    expect(toUserMessage({ message: 'x', status: 429 })).toMatch(/Terlalu banyak/)
  })

  it('memakai pesan cadangan untuk nilai tak dikenal', () => {
    expect(toUserMessage(undefined, 'cadangan')).toBe('cadangan')
    expect(toUserMessage({}, 'cadangan')).toBe('cadangan')
    expect(toUserMessage({ message: 'relation "x" does not exist' }, 'cadangan')).toBe('cadangan')
  })

  it('meneruskan string apa adanya', () => {
    expect(toUserMessage('halo')).toBe('halo')
  })
})
