import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, CheckCheck } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { unwrap, unwrapVoid } from '@/lib/db'
import { formatDateTime } from '@/lib/format'
import { toUserMessage } from '@/lib/errors'
import { cn } from '@/lib/cn'
import { useAccess } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast-context'

interface NotificationRow {
  id: string
  title: string
  body: string | null
  link: string | null
  is_read: boolean
  created_at: string
}

export function NotificationBell() {
  const { access } = useAccess()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const key = ['notifications', access.userId] as const

  const { data = [] } = useQuery({
    queryKey: key,
    refetchInterval: 60_000,
    queryFn: async () =>
      unwrap<NotificationRow[]>(
        await supabase
          .from('notifications')
          .select('id,title,body,link,is_read,created_at')
          .order('created_at', { ascending: false })
          .limit(15),
      ),
  })

  const unread = data.filter((n) => !n.is_read).length

  const markRead = useMutation({
    mutationFn: async (ids: string[]) => {
      unwrapVoid(
        await supabase
          .from('notifications')
          .update({ is_read: true, read_at: new Date().toISOString() })
          .in('id', ids),
      )
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
    onError: (e) => toast.error('Gagal menandai dibaca', toUserMessage(e)),
  })

  useEffect(() => {
    if (!open) return
    function onPointer(e: PointerEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  function openItem(n: NotificationRow) {
    if (!n.is_read) markRead.mutate([n.id])
    setOpen(false)
    // Hanya tautan internal yang diikuti.
    if (n.link && n.link.startsWith('/') && !n.link.startsWith('//')) navigate(n.link)
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-label={unread > 0 ? `Notifikasi, ${unread} belum dibaca` : 'Notifikasi'}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((o) => !o)}
        className="relative inline-flex size-9 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 && (
          <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] leading-4 font-semibold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
            <p className="text-sm font-semibold text-slate-900">Notifikasi</p>
            {unread > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => markRead.mutate(data.filter((n) => !n.is_read).map((n) => n.id))}
                loading={markRead.isPending}
              >
                <CheckCheck className="size-4" aria-hidden />
                Tandai semua
              </Button>
            )}
          </div>
          {data.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">Belum ada notifikasi.</p>
          ) : (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {data.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openItem(n)}
                    className={cn('w-full px-4 py-3 text-left hover:bg-slate-50', !n.is_read && 'bg-brand-50/60')}
                  >
                    <p className={cn('text-sm text-slate-900', !n.is_read && 'font-semibold')}>{n.title}</p>
                    {n.body && <p className="mt-0.5 line-clamp-2 text-sm text-slate-600">{n.body}</p>}
                    <p className="mt-1 text-xs text-slate-500">{formatDateTime(n.created_at)}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
