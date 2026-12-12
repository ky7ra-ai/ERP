/** Hasil RPC import_products() setelah divalidasi bentuknya. */
export interface ImportReport {
  dryRun: boolean
  applied: boolean
  total: number
  /** Perkiraan (dry run) atau hasil nyata (setelah diterapkan). */
  inserted: number
  updated: number
  errors: Array<{ row: number; sku: string; messages: string[] }>
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0
}

export function parseImportReport(raw: unknown): ImportReport {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Respons impor dari server tidak dikenali.')
  }
  const o = raw as Record<string, unknown>
  const errors: ImportReport['errors'] = []
  if (Array.isArray(o.errors)) {
    for (const e of o.errors) {
      if (e === null || typeof e !== 'object') continue
      const r = e as Record<string, unknown>
      errors.push({
        row: num(r.row),
        sku: typeof r.sku === 'string' ? r.sku : '',
        messages: Array.isArray(r.messages) ? r.messages.filter((m): m is string => typeof m === 'string') : [],
      })
    }
  }
  return {
    dryRun: o.dry_run === true,
    applied: o.applied === true,
    total: num(o.total),
    inserted: num(o.inserted ?? o.would_insert),
    updated: num(o.updated ?? o.would_update),
    errors,
  }
}
