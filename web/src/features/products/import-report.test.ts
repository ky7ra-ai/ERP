import { describe, expect, it } from 'vitest'
import { parseImportReport } from './import-report'

describe('parseImportReport', () => {
  it('membaca hasil dry run (would_insert / would_update)', () => {
    expect(
      parseImportReport({ dry_run: true, applied: false, total: 3, would_insert: 2, would_update: 1, errors: [] }),
    ).toEqual({ dryRun: true, applied: false, total: 3, inserted: 2, updated: 1, errors: [] })
  })

  it('membaca hasil penerapan (inserted / updated)', () => {
    const r = parseImportReport({ dry_run: false, applied: true, total: 4, inserted: 3, updated: 1, errors: [] })
    expect(r).toMatchObject({ applied: true, dryRun: false, inserted: 3, updated: 1 })
  })

  it('membaca galat per baris dan membuang pesan non-teks', () => {
    const r = parseImportReport({
      dry_run: true,
      applied: false,
      total: 2,
      would_insert: 1,
      would_update: 0,
      errors: [{ row: 3, sku: 'X', messages: ['SKU ganda di dalam file', 5, null] }, null, 'rusak'],
    })
    expect(r.errors).toEqual([{ row: 3, sku: 'X', messages: ['SKU ganda di dalam file'] }])
  })

  it('menolak respons yang bukan objek', () => {
    expect(() => parseImportReport(null)).toThrow()
    expect(() => parseImportReport([])).toThrow()
    expect(() => parseImportReport('x')).toThrow()
  })

  it('bersikap defensif terhadap angka hilang', () => {
    expect(parseImportReport({})).toEqual({
      dryRun: false,
      applied: false,
      total: 0,
      inserted: 0,
      updated: 0,
      errors: [],
    })
  })
})
