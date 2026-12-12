import { describe, expect, it } from 'vitest'
import { diffIds, groupByModule, type PermissionRow } from '@/features/settings/queries'

const p = (id: string, module: string): PermissionRow => ({ id, code: `${module}.${id}`, module, action: id, description: '' })

describe('diffIds', () => {
  it('memisahkan yang ditambah dan dicabut', () => {
    expect(diffIds(new Set(['a', 'b']), new Set(['b', 'c']))).toEqual({ add: ['c'], remove: ['a'] })
  })
  it('kosong bila sama', () => {
    expect(diffIds(new Set(['a']), new Set(['a']))).toEqual({ add: [], remove: [] })
  })
})

describe('groupByModule', () => {
  it('mengelompokkan sesuai urutan kemunculan modul', () => {
    const g = groupByModule([p('1', 'products'), p('2', 'products'), p('3', 'users')])
    expect(g.map((x) => [x.module, x.items.length])).toEqual([
      ['products', 2],
      ['users', 1],
    ])
  })
})
