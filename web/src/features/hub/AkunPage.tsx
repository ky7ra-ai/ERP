import { useState } from 'react'
import { Building2, Info, LogOut, ScrollText, ShieldCheck, UserCog } from 'lucide-react'
import { useAccess, useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/card'
import { ConfirmDialog, Modal } from '@/components/ui/modal'
import { useToast } from '@/components/ui/toast-context'
import { BUILD_LABEL } from '@/lib/build-info'
import { toUserMessage } from '@/lib/errors'
import { useDocumentTitle } from '@/lib/hooks'
import { HubSection } from '@/features/hub/Hub'

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || '?'
  )
}

export function AkunPage() {
  useDocumentTitle('Akun')
  const { access, can } = useAccess()
  const { signOut } = useAuth()
  const toast = useToast()
  const [info, setInfo] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [busy, setBusy] = useState(false)

  async function handleSignOut() {
    setBusy(true)
    try {
      await signOut()
    } catch (e) {
      toast.error('Gagal keluar', toUserMessage(e))
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-5 flex items-center gap-4 rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 p-4 text-white shadow-md shadow-brand-500/20">
        <div
          aria-hidden
          className="flex size-14 shrink-0 items-center justify-center rounded-full bg-white/20 text-lg font-semibold"
        >
          {initialsOf(access.fullName)}
        </div>
        <div className="min-w-0">
          <p className="truncate text-base font-semibold">{access.fullName || 'Pengguna'}</p>
          <p className="truncate text-sm text-brand-100">{access.companyName}</p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {access.roles.length === 0 ? (
              <Badge tone="slate">Tanpa role</Badge>
            ) : (
              access.roles.map((r) => (
                <span key={r} className="rounded-full bg-white/20 px-2 py-0.5 text-xs font-medium">
                  {r}
                </span>
              ))
            )}
          </div>
        </div>
      </div>

      <HubSection
        title="Manajemen Pengguna"
        entries={[
          can('users.view') ? { to: '/pengaturan/pengguna', label: 'Pengguna', description: 'Multi-user login, role, dan izin', icon: UserCog } : null,
          can('roles.view') ? { to: '/pengaturan/role', label: 'Role & izin', icon: ShieldCheck } : null,
          can('audit.view') ? { to: '/pengaturan/audit', label: 'Audit log aktivitas', icon: ScrollText } : null,
          can('settings.view') ? { to: '/pengaturan/perusahaan', label: 'Data perusahaan', icon: Building2 } : null,
        ]}
      />

      <HubSection
        entries={[
          { label: 'Informasi aplikasi', description: 'Versi dan data perusahaan', icon: Info, onClick: () => setInfo(true) },
          { label: 'Keluar', description: 'Akhiri sesi di perangkat ini', icon: LogOut, tone: 'danger', onClick: () => setLeaving(true) },
        ]}
      />

      <Modal
        open={info}
        onClose={() => setInfo(false)}
        title="Informasi aplikasi"
        footer={<Button variant="secondary" onClick={() => setInfo(false)}>Tutup</Button>}
      >
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-slate-500">Aplikasi</dt>
            <dd className="font-medium text-slate-900">EDISON Business Management</dd>
          </div>
          <div>
            <dt className="text-slate-500">Perusahaan</dt>
            <dd className="font-medium text-slate-900">{access.companyName}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Build</dt>
            <dd className="font-mono text-xs text-slate-900">{BUILD_LABEL}</dd>
          </div>
          <p className="text-xs text-slate-500">
            Sebutkan baris Build di atas saat melaporkan masalah agar versi yang dipakai mudah dipastikan.
          </p>
        </dl>
      </Modal>

      <ConfirmDialog
        open={leaving}
        onClose={() => setLeaving(false)}
        onConfirm={() => void handleSignOut()}
        title="Keluar dari akun?"
        description="Anda perlu masuk lagi dengan email dan kata sandi untuk memakai aplikasi."
        confirmLabel="Keluar"
        tone="danger"
        busy={busy}
      />
    </div>
  )
}
