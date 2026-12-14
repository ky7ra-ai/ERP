import { BUILD_LABEL } from '@/lib/build-info'
import type { ReactNode } from 'react'
import { Zap } from 'lucide-react'
import { cn } from '@/lib/cn'

export function Brand({
  inverted = false,
  compact = false,
  className,
}: {
  inverted?: boolean
  /** Hanya ikon (untuk header ponsel dan rel kiri). */
  compact?: boolean
  className?: string
}) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div className="flex size-9 items-center justify-center rounded-lg bg-brand-500 text-white shadow-sm shadow-brand-500/30">
        <Zap className="size-5" aria-hidden fill="currentColor" />
      </div>
      <div className={cn('leading-tight', compact && 'sr-only')}>
        <p className={cn('text-sm font-bold tracking-wide', inverted ? 'text-white' : 'text-slate-900')}>EDISON</p>
        <p className={cn('text-[11px]', inverted ? 'text-slate-400' : 'text-slate-500')}>Business Management</p>
      </div>
    </div>
  )
}

/** Tata letak layar penuh dengan kartu di tengah (login, setup, akun diblokir). */
export function CenteredCard({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-brand-50 to-white px-4 py-10">
      <Brand className="mb-6" />
      <div className={cn('w-full rounded-2xl border border-brand-100 bg-white p-6 shadow-xl shadow-brand-500/10 sm:p-8', wide ? 'max-w-lg' : 'max-w-md')}>
        {children}
      </div>
      <p className="mt-6 text-xs text-slate-400">Build: {BUILD_LABEL}</p>
    </div>
  )
}
