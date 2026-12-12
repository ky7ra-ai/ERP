import { Suspense, useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { LogOut, Menu, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useAccess, useAuth } from '@/auth/auth-context'
import { Brand } from '@/components/layout/Brand'
import { NotificationBell } from '@/components/layout/NotificationBell'
import { visibleNav } from '@/components/layout/nav'
import { IconButton } from '@/components/ui/button'
import { LoadingBlock } from '@/components/ui/card'
import { useToast } from '@/components/ui/toast-context'
import { toUserMessage } from '@/lib/errors'

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { can } = useAccess()
  const groups = useMemo(() => visibleNav(can), [can])

  return (
    <nav aria-label="Menu utama" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {groups.map((g, i) => (
        <div key={g.label ?? `g${i}`}>
          {g.label && (
            <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">{g.label}</p>
          )}
          <ul className="space-y-0.5">
            {g.items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-brand-500 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white',
                    )
                  }
                >
                  <item.icon className="size-4.5 shrink-0" aria-hidden />
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

export function AppLayout() {
  const { access } = useAccess()
  const { signOut } = useAuth()
  const toast = useToast()
  const [drawer, setDrawer] = useState(false)

  useEffect(() => {
    if (!drawer) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drawer])

  async function handleSignOut() {
    try {
      await signOut()
    } catch (e) {
      toast.error('Gagal keluar', toUserMessage(e))
    }
  }

  const initials = access.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('')

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      {/* Sidebar desktop */}
      <aside className="sticky top-0 hidden h-dvh flex-col bg-slate-900 lg:flex">
        <div className="border-b border-slate-800 px-4 py-4">
          <Brand inverted />
        </div>
        <SidebarNav />
        <div className="border-t border-slate-800 px-4 py-3">
          <p className="truncate text-xs text-slate-400">{access.companyName}</p>
        </div>
      </aside>

      {/* Laci seluler */}
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Tutup menu"
            className="absolute inset-0 bg-slate-950/60"
            onClick={() => setDrawer(false)}
          />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-4">
              <Brand inverted />
              <IconButton label="Tutup menu" onClick={() => setDrawer(false)} className="text-slate-300 hover:bg-slate-800 hover:text-white">
                <X className="size-5" />
              </IconButton>
            </div>
            <SidebarNav onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <IconButton label="Buka menu" onClick={() => setDrawer(true)} className="lg:hidden">
            <Menu className="size-5" />
          </IconButton>
          <p className="min-w-0 flex-1 truncate text-sm font-medium text-slate-600 lg:hidden">{access.companyName}</p>
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell />
            <div className="ml-2 hidden items-center gap-2 sm:flex">
              <div
                aria-hidden
                className="flex size-8 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white"
              >
                {initials || '?'}
              </div>
              <div className="leading-tight">
                <p className="max-w-40 truncate text-sm font-medium text-slate-900">{access.fullName || 'Pengguna'}</p>
                <p className="max-w-40 truncate text-xs text-slate-500">{access.roles.join(', ') || 'Tanpa role'}</p>
              </div>
            </div>
            <IconButton label="Keluar" onClick={() => void handleSignOut()} className="ml-1">
              <LogOut className="size-4.5" />
            </IconButton>
          </div>
        </header>
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Suspense fallback={<LoadingBlock />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  )
}
