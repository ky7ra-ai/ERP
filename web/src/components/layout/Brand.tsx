import { BUILD_LABEL } from '@/lib/build-info'
import type { ReactNode } from 'react'
import { Zap } from 'lucide-react'
import { cn } from '@/lib/cn'

export function Brand({ inverted = false, className }: { inverted?: boolean; className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div className="flex size-9 items-center justify-center rounded-lg bg-brand-500 text-slate-950">
        <Zap className="size-5" aria-hidden fill="currentColor" />
      </div>
      <div className="leading-tight">
        <p className={cn('text-sm font-bold tracking-wide', inverted ? 'text-white' : 'text-slate-900')}>EDISON</p>
        <p className={cn('text-[11px]', inverted ? 'text-slate-400' : 'text-slate-500')}>Business Management</p>
      </div>
    </div>
  )
}

/** Tata letak layar penuh dengan kartu di tengah (login, setup, akun diblokir). */
export function CenteredCard({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-slate-950 px-4 py-10">
      <Brand inverted className="mb-6" />
      <div className={cn('w-full rounded-2xl bg-white p-6 shadow-2xl sm:p-8', wide ? 'max-w-lg' : 'max-w-md')}>
        {children}
      </div>
      <p className="mt-6 text-xs text-slate-500">Build: {BUILD_LABEL}</p>
    </div>
  )
}
