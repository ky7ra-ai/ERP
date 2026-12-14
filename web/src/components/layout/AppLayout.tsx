import { Suspense } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { cn } from '@/lib/cn'
import { useAccess } from '@/auth/auth-context'
import { Brand } from '@/components/layout/Brand'
import { NotificationBell } from '@/components/layout/NotificationBell'
import { activeTab, TABS } from '@/components/layout/tabs'
import { LoadingBlock } from '@/components/ui/card'

/** Navbar bawah (ponsel) / rel kiri (layar lebar) dengan empat tab. */
function TabBar({ vertical = false }: { vertical?: boolean }) {
  const { pathname } = useLocation()
  const current = activeTab(pathname)

  return (
    <nav
      aria-label="Menu utama"
      className={cn(vertical ? 'flex flex-col gap-1 px-2 py-3' : 'grid grid-cols-4 gap-1 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]')}
    >
      {TABS.map((tab) => {
        const active = current?.to === tab.to
        return (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.to === '/'}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium transition-colors',
              vertical && 'py-3',
              active ? 'bg-brand-50 text-brand-600' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800',
            )}
          >
            <tab.icon className="size-6" strokeWidth={active ? 2.25 : 1.75} aria-hidden />
            {tab.label}
          </NavLink>
        )
      })}
    </nav>
  )
}

export function AppLayout() {
  const { access } = useAccess()

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[6rem_1fr]">
      {/* Rel kiri untuk layar lebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex justify-center border-b border-slate-100 py-4">
          <Brand compact />
        </div>
        <TabBar vertical />
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <div className="lg:hidden">
            <Brand compact />
          </div>
          <p className="min-w-0 flex-1 truncate text-sm font-medium text-slate-700">{access.companyName}</p>
          <NotificationBell />
        </header>

        <main className="min-w-0 flex-1 px-4 py-5 pb-28 sm:px-6 lg:px-8 lg:pb-8">
          <Suspense fallback={<LoadingBlock />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      {/* Navbar bawah untuk ponsel */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden">
        <TabBar />
      </div>
    </div>
  )
}
