import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ScrollText } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { PAGE_SIZE, pageRange, totalPages } from '@/lib/db'
import { formatDateTime } from '@/lib/format'
import { useDocumentTitle } from '@/lib/hooks'
import { Button } from '@/components/ui/button'
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/components/ui/card'
import { Field, Input, Select } from '@/components/ui/form'
import { Modal } from '@/components/ui/modal'
import { Pagination, Table, TableWrap, Td, Th } from '@/components/ui/table'
import {
  ACTION_LABEL,
  AUDIT_TABLES,
  changeRows,
  dayStartIso,
  nextDayStartIso,
  showValue,
  tableLabel,
} from '@/features/settings/audit-utils'
import type { Tables } from '@/types/database'

type Entry = Tables<'audit_logs'>

interface Filters {
  table: string
  action: string
  from: string
  to: string
}

const EMPTY: Filters = { table: '', action: '', from: '', to: '' }

function useAuditPage(filters: Filters, page: number) {
  return useQuery({
    queryKey: ['settings', 'audit', filters, page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const [from, to] = pageRange(page)
      let q = supabase
        .from('audit_logs')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)
      if (filters.table) q = q.eq('table_name', filters.table)
      if (filters.action) q = q.eq('action', filters.action)
      const start = filters.from ? dayStartIso(filters.from) : null
      const end = filters.to ? nextDayStartIso(filters.to) : null
      if (start) q = q.gte('created_at', start)
      if (end) q = q.lt('created_at', end)
      const { data, count, error } = await q
      if (error) throw error

      // Nama pelaku; baris profil yang tidak terlihat (tanpa izin users.view) jatuh ke id singkat.
      const actorIds = [...new Set(data.map((r) => r.actor_id).filter((x): x is string => x !== null))]
      const names = new Map<string, string>()
      if (actorIds.length > 0) {
        const profiles = await supabase.from('profiles').select('id,full_name').in('id', actorIds)
        if (!profiles.error) for (const p of profiles.data) names.set(p.id, p.full_name)
      }
      return { rows: data, count: count ?? 0, names }
    },
  })
}

function actionTone(a: string) {
  return a === 'INSERT' ? 'green' : a === 'DELETE' ? 'red' : 'amber'
}

function DetailModal({ entry, actor, onClose }: { entry: Entry; actor: string; onClose: () => void }) {
  const rows = changeRows(entry)
  return (
    <Modal open onClose={onClose} title={`${ACTION_LABEL[entry.action] ?? entry.action} · ${tableLabel(entry.table_name)}`} size="lg">
      <dl className="mb-4 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="inline text-slate-500">Waktu: </dt>
          <dd className="inline">{formatDateTime(entry.created_at)}</dd>
        </div>
        <div>
          <dt className="inline text-slate-500">Pelaku: </dt>
          <dd className="inline">{actor}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="inline text-slate-500">ID data: </dt>
          <dd className="inline">
            <code className="text-xs">{entry.record_id ?? '—'}</code>
          </dd>
        </div>
        {entry.reason && (
          <div className="sm:col-span-2">
            <dt className="inline text-slate-500">Alasan: </dt>
            <dd className="inline">{entry.reason}</dd>
          </div>
        )}
      </dl>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">Tidak ada kolom yang tercatat berubah.</p>
      ) : (
        <TableWrap className="max-h-96 overflow-y-auto rounded-lg border border-slate-200">
          <Table>
            <thead>
              <tr>
                <Th>Kolom</Th>
                <Th>Sebelum</Th>
                <Th>Sesudah</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.field}>
                  <Td className="font-mono text-xs">{r.field}</Td>
                  <Td className="max-w-[16rem] text-xs break-words text-slate-600">{showValue(r.before)}</Td>
                  <Td className="max-w-[16rem] text-xs break-words">{showValue(r.after)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
      )}
      <div className="mt-4 flex justify-end">
        <Button variant="secondary" onClick={onClose}>
          Tutup
        </Button>
      </div>
    </Modal>
  )
}

export function AuditPage() {
  useDocumentTitle('Audit Log')
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<Entry | null>(null)
  const result = useAuditPage(filters, page)

  const set = (patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }))
    setPage(1)
  }
  const filtering = JSON.stringify(filters) !== JSON.stringify(EMPTY)
  const actorName = (e: Entry) => (e.actor_id ? (result.data?.names.get(e.actor_id) ?? `${e.actor_id.slice(0, 8)}…`) : 'Sistem')

  let body
  if (result.isPending) body = <LoadingBlock />
  else if (result.error) body = <ErrorState error={result.error} onRetry={() => void result.refetch()} />
  else if (result.data.rows.length === 0)
    body = <EmptyState icon={ScrollText} title="Tidak ada catatan" description={filtering ? 'Ubah atau hapus filter.' : 'Belum ada aktivitas tercatat.'} />
  else
    body = (
      <>
        <TableWrap>
          <Table>
            <thead>
              <tr>
                <Th>Waktu</Th>
                <Th>Pelaku</Th>
                <Th>Aksi</Th>
                <Th>Data</Th>
                <Th>Perubahan</Th>
                <Th>
                  <span className="sr-only">Rincian</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {result.data.rows.map((e) => (
                <tr key={e.id}>
                  <Td className="text-xs whitespace-nowrap">{formatDateTime(e.created_at)}</Td>
                  <Td>{actorName(e)}</Td>
                  <Td>
                    <Badge tone={actionTone(e.action)}>{ACTION_LABEL[e.action] ?? e.action}</Badge>
                  </Td>
                  <Td>{tableLabel(e.table_name)}</Td>
                  <Td className="max-w-xs truncate text-xs text-slate-600">
                    {e.action === 'UPDATE' ? (e.changed_fields ?? []).filter((f) => f !== 'updated_at').join(', ') || '—' : '—'}
                    {e.reason && <span className="block text-slate-500">Alasan: {e.reason}</span>}
                  </Td>
                  <Td className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => setOpen(e)}>
                      Rincian
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
        <Pagination
          page={page}
          pageCount={totalPages(result.data.count)}
          total={result.data.count}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </>
    )

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Audit Log" description="Jejak perubahan data. Catatan tidak dapat diubah atau dihapus." />
      <Card>
        <div className="grid gap-3 border-b border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Data" htmlFor="au-table">
            <Select id="au-table" value={filters.table} onChange={(e) => set({ table: e.target.value })}>
              <option value="">Semua</option>
              {AUDIT_TABLES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Aksi" htmlFor="au-action">
            <Select id="au-action" value={filters.action} onChange={(e) => set({ action: e.target.value })}>
              <option value="">Semua</option>
              <option value="INSERT">Tambah</option>
              <option value="UPDATE">Ubah</option>
              <option value="DELETE">Hapus</option>
            </Select>
          </Field>
          <Field label="Dari tanggal" htmlFor="au-from">
            <Input id="au-from" type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} />
          </Field>
          <Field label="Sampai tanggal" htmlFor="au-to">
            <Input id="au-to" type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} />
          </Field>
          <div className="flex items-end">
            <Button variant="secondary" disabled={!filtering} onClick={() => set({ ...EMPTY })}>
              Reset filter
            </Button>
          </div>
        </div>
        {body}
      </Card>
      {open && <DetailModal entry={open} actor={actorName(open)} onClose={() => setOpen(null)} />}
    </div>
  )
}
