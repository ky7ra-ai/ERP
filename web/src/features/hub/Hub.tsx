import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Badge } from '@/components/ui/card'

export interface HubEntry {
  to?: string
  label: string
  description?: string
  icon: LucideIcon
  /** Modul belum dibangun; tampil redup dan tidak dapat dibuka. */
  soon?: boolean
  onClick?: () => void
  tone?: 'default' | 'danger'
}

function EntryBody({ entry }: { entry: HubEntry }) {
  const danger = entry.tone === 'danger'
  return (
    <>
      <span
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-xl',
          danger ? 'bg-red-50 text-red-600' : 'bg-brand-50 text-brand-600',
        )}
      >
        <entry.icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block truncate text-sm font-semibold', danger ? 'text-red-700' : 'text-slate-900')}>
          {entry.label}
        </span>
        {entry.description && <span className="block truncate text-xs text-slate-500">{entry.description}</span>}
      </span>
      {entry.soon ? (
        <Badge tone="slate">Segera</Badge>
      ) : (
        <ChevronRight className="size-4 shrink-0 text-slate-400" aria-hidden />
      )}
    </>
  )
}

const rowClass = 'flex w-full items-center gap-3 px-4 py-3 text-left'

export function HubRow({ entry }: { entry: HubEntry }) {
  if (entry.soon) {
    return (
      <div className={cn(rowClass, 'opacity-60')} aria-disabled="true">
        <EntryBody entry={entry} />
      </div>
    )
  }
  if (entry.to) {
    return (
      <Link to={entry.to} className={cn(rowClass, 'hover:bg-slate-50 active:bg-brand-50')}>
        <EntryBody entry={entry} />
      </Link>
    )
  }
  return (
    <button type="button" onClick={entry.onClick} className={cn(rowClass, 'hover:bg-slate-50 active:bg-brand-50')}>
      <EntryBody entry={entry} />
    </button>
  )
}

/** Kartu berisi daftar menu; entri `null` (karena izin) dibuang. */
export function HubSection({ title, entries, children }: { title?: string; entries: Array<HubEntry | null>; children?: ReactNode }) {
  const list = entries.filter((e): e is HubEntry => e !== null)
  if (list.length === 0 && !children) return null
  return (
    <section className="mb-5">
      {title && <h2 className="mb-2 px-1 text-xs font-semibold tracking-wider text-slate-500 uppercase">{title}</h2>}
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {list.map((e) => (
          <HubRow key={e.label} entry={e} />
        ))}
        {children}
      </div>
    </section>
  )
}
