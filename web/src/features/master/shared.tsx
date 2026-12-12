import { useMemo, useState, type ReactNode } from 'react'
import { Pencil, Plus, Power, Search, Trash2 } from 'lucide-react'
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/components/ui/card'
import { Button, IconButton } from '@/components/ui/button'
import { Input } from '@/components/ui/form'
import { ConfirmDialog } from '@/components/ui/modal'
import { useDocumentTitle } from '@/lib/hooks'
import type { LucideIcon } from 'lucide-react'

export function ActiveBadge({ active }: { active: boolean }) {
  return <Badge tone={active ? 'green' : 'slate'}>{active ? 'Aktif' : 'Nonaktif'}</Badge>
}

export function SearchBox({
  value,
  onChange,
  placeholder = 'Cari…',
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  return (
    <div className="relative w-full sm:max-w-xs">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
      <Input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="pl-9"
      />
    </div>
  )
}

interface RowActionsProps {
  name: string
  active: boolean
  canManage: boolean
  onEdit: () => void
  onToggle: () => void
  onDelete?: () => void
  busy?: boolean
}

export function RowActions({ name, active, canManage, onEdit, onToggle, onDelete, busy }: RowActionsProps) {
  if (!canManage) return null
  return (
    <div className="flex items-center justify-end gap-0.5">
      <IconButton label={`Ubah ${name}`} onClick={onEdit} disabled={busy}>
        <Pencil className="size-4" />
      </IconButton>
      <IconButton label={active ? `Nonaktifkan ${name}` : `Aktifkan ${name}`} onClick={onToggle} disabled={busy}>
        <Power className="size-4" />
      </IconButton>
      {onDelete && (
        <IconButton label={`Hapus ${name}`} tone="danger" onClick={onDelete} disabled={busy}>
          <Trash2 className="size-4" />
        </IconButton>
      )}
    </div>
  )
}

interface MasterFrameProps<T extends { id: string }> {
  title: string
  description: string
  icon: LucideIcon
  singular: string
  canManage: boolean
  isPending: boolean
  error: unknown
  onRetry: () => void
  rows: T[] | undefined
  /** Teks gabungan untuk pencarian sisi klien. */
  searchText: (row: T) => string
  renderTable: (rows: T[]) => ReactNode
  /** Dipanggil saat tombol tambah ditekan. */
  onCreate: () => void
  extraActions?: ReactNode
  deleting: T | null
  deleteLabel: (row: T) => string
  deleteBusy: boolean
  onCancelDelete: () => void
  onConfirmDelete: (row: T) => void
  children?: ReactNode
}

/** Kerangka daftar master data sederhana: judul, pencarian, status muat/galat/kosong, dialog hapus. */
export function MasterFrame<T extends { id: string }>(props: MasterFrameProps<T>) {
  useDocumentTitle(props.title)
  const [search, setSearch] = useState('')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!props.rows) return []
    if (!q) return props.rows
    return props.rows.filter((r) => props.searchText(r).toLowerCase().includes(q))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.rows, search])

  let body: ReactNode
  if (props.isPending) body = <LoadingBlock />
  else if (props.error) body = <ErrorState error={props.error} onRetry={props.onRetry} />
  else if (!props.rows || props.rows.length === 0)
    body = (
      <EmptyState
        icon={props.icon}
        title={`Belum ada ${props.singular}`}
        description={props.canManage ? `Tambahkan ${props.singular} pertama Anda.` : undefined}
        action={
          props.canManage ? (
            <Button onClick={props.onCreate}>
              <Plus className="size-4" aria-hidden />
              Tambah {props.singular}
            </Button>
          ) : undefined
        }
      />
    )
  else if (filtered.length === 0)
    body = <EmptyState icon={Search} title="Tidak ada hasil" description={`Tidak ada ${props.singular} yang cocok dengan “${search.trim()}”.`} />
  else body = props.renderTable(filtered)

  return (
    <div>
      <PageHeader
        title={props.title}
        description={props.description}
        actions={
          <>
            {props.extraActions}
            {props.canManage && (
              <Button onClick={props.onCreate}>
                <Plus className="size-4" aria-hidden />
                Tambah {props.singular}
              </Button>
            )}
          </>
        }
      />
      <Card>
        <div className="border-b border-slate-200 p-3">
          <SearchBox value={search} onChange={setSearch} placeholder={`Cari ${props.singular}…`} />
        </div>
        {body}
      </Card>
      {props.children}
      <ConfirmDialog
        open={props.deleting !== null}
        onClose={props.onCancelDelete}
        onConfirm={() => props.deleting && props.onConfirmDelete(props.deleting)}
        title={`Hapus ${props.singular}?`}
        description={
          props.deleting ? (
            <>
              <strong>{props.deleteLabel(props.deleting)}</strong> akan dihapus permanen. Bila sudah dipakai data lain,
              penghapusan ditolak — gunakan <em>Nonaktifkan</em> sebagai gantinya.
            </>
          ) : null
        }
        confirmLabel="Hapus"
        busy={props.deleteBusy}
      />
    </div>
  )
}
