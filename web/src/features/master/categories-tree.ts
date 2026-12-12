export interface CategoryNode {
  id: string
  name: string
  parent_id: string | null
}

const MAX_DEPTH = 20

/** Jalur lengkap "Induk › Anak" untuk satu kategori. Aman terhadap data siklus (dibatasi kedalaman). */
export function categoryPath(id: string, byId: Map<string, CategoryNode>): string {
  const parts: string[] = []
  const seen = new Set<string>()
  let cur: CategoryNode | undefined = byId.get(id)
  while (cur && !seen.has(cur.id) && parts.length < MAX_DEPTH) {
    parts.unshift(cur.name)
    seen.add(cur.id)
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined
  }
  return parts.join(' › ')
}

/** Id kategori beserta seluruh turunannya (untuk mencegah memilih turunan sendiri sebagai induk). */
export function descendantIds(rootId: string, all: CategoryNode[]): Set<string> {
  const children = new Map<string, string[]>()
  for (const c of all) {
    if (c.parent_id) children.set(c.parent_id, [...(children.get(c.parent_id) ?? []), c.id])
  }
  const out = new Set<string>([rootId])
  const stack = [rootId]
  while (stack.length > 0) {
    const id = stack.pop() as string
    for (const child of children.get(id) ?? []) {
      if (!out.has(child)) {
        out.add(child)
        stack.push(child)
      }
    }
  }
  return out
}

/** Kategori terurut menurut jalur (untuk tampilan & pilihan), lengkap dengan jalurnya. */
export function sortedWithPaths<T extends CategoryNode>(all: T[]): Array<T & { path: string }> {
  const byId = new Map(all.map((c) => [c.id, c]))
  return all
    .map((c) => ({ ...c, path: categoryPath(c.id, byId) }))
    .sort((a, b) => a.path.localeCompare(b.path, 'id'))
}
