import { describe, expect, it } from 'vitest'
import { categoryPath, descendantIds, sortedWithPaths, type CategoryNode } from './categories-tree'

const data: CategoryNode[] = [
  { id: 'a', name: 'Elektronik', parent_id: null },
  { id: 'b', name: 'Kabel', parent_id: 'a' },
  { id: 'c', name: 'USB', parent_id: 'b' },
  { id: 'd', name: 'Aksesoris', parent_id: null },
]
const byId = new Map(data.map((c) => [c.id, c]))

describe('categoryPath', () => {
  it('menyusun jalur dari akar', () => {
    expect(categoryPath('a', byId)).toBe('Elektronik')
    expect(categoryPath('c', byId)).toBe('Elektronik › Kabel › USB')
  })

  it('mengembalikan teks kosong untuk id tak dikenal', () => {
    expect(categoryPath('zzz', byId)).toBe('')
  })

  it('tidak berputar selamanya bila data siklus', () => {
    const cyc = new Map<string, CategoryNode>([
      ['x', { id: 'x', name: 'X', parent_id: 'y' }],
      ['y', { id: 'y', name: 'Y', parent_id: 'x' }],
    ])
    expect(categoryPath('x', cyc)).toBe('Y › X')
  })
})

describe('descendantIds', () => {
  it('memuat diri sendiri dan seluruh turunan', () => {
    expect([...descendantIds('a', data)].sort()).toEqual(['a', 'b', 'c'])
    expect([...descendantIds('c', data)]).toEqual(['c'])
    expect([...descendantIds('d', data)]).toEqual(['d'])
  })
})

describe('sortedWithPaths', () => {
  it('mengurutkan menurut jalur sehingga anak berada tepat di bawah induknya', () => {
    expect(sortedWithPaths(data).map((c) => c.path)).toEqual([
      'Aksesoris',
      'Elektronik',
      'Elektronik › Kabel',
      'Elektronik › Kabel › USB',
    ])
  })
})
