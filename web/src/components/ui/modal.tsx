import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Button, IconButton } from '@/components/ui/button'
import { Textarea, Field } from '@/components/ui/form'

type Size = 'sm' | 'md' | 'lg' | 'xl'

const widths: Record<Size, string> = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
}

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  size?: Size
  /** false = tidak bisa ditutup dengan ESC / klik latar (mis. saat menyimpan). */
  dismissible?: boolean
}

/**
 * Dialog modal berbasis elemen <dialog> native: fokus terkunci di dalam dialog,
 * ESC menutup, dan latar belakang tidak dapat diinteraksi. Isi dirender hanya saat terbuka,
 * sehingga state formulir di dalamnya selalu segar pada setiap pembukaan.
 */
export function Modal({ open, onClose, title, description, children, footer, size = 'md', dismissible = true }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    else if (!open && d.open) d.close()
  }, [open])

  function handleCancel(e: SyntheticEvent) {
    if (!dismissible) e.preventDefault()
  }

  function handleClose() {
    // Hanya bila ditutup oleh pengguna (ESC); penutupan terprogram sudah ditangani induk.
    if (open) onClose()
  }

  return (
    <dialog
      ref={ref}
      onCancel={handleCancel}
      onClose={handleClose}
      onClick={(e) => {
        if (dismissible && e.target === e.currentTarget) onClose()
      }}
      aria-labelledby="modal-title"
      className={cn(
        'm-auto w-[calc(100%-2rem)] rounded-xl bg-white p-0 shadow-2xl backdrop:bg-slate-950/50',
        widths[size],
      )}
    >
      {open && (
        <div className="flex max-h-[85vh] flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
            <div className="min-w-0">
              <h2 id="modal-title" className="text-base font-semibold text-slate-900">
                {title}
              </h2>
              {description && <p className="mt-0.5 text-sm text-slate-600">{description}</p>}
            </div>
            <IconButton label="Tutup" onClick={onClose} disabled={!dismissible} className="-mr-2 -mt-1">
              <X className="size-4" />
            </IconButton>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 rounded-b-xl">
              {footer}
            </div>
          )}
        </div>
      )}
    </dialog>
  )
}

interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  onConfirm: (reason: string) => void
  title: string
  description: ReactNode
  confirmLabel?: string
  tone?: 'danger' | 'primary'
  busy?: boolean
  /** Bila diisi, menampilkan kolom alasan. */
  reasonLabel?: string
  reasonRequired?: boolean
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Ya, lanjutkan',
  tone = 'danger',
  busy = false,
  reasonLabel,
  reasonRequired = false,
}: ConfirmDialogProps) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm" dismissible={!busy}>
      <ConfirmBody
        onClose={onClose}
        onConfirm={onConfirm}
        description={description}
        confirmLabel={confirmLabel}
        tone={tone}
        busy={busy}
        reasonLabel={reasonLabel}
        reasonRequired={reasonRequired}
      />
    </Modal>
  )
}

function ConfirmBody({
  onClose,
  onConfirm,
  description,
  confirmLabel,
  tone,
  busy,
  reasonLabel,
  reasonRequired,
}: Omit<ConfirmDialogProps, 'open' | 'title'> & { confirmLabel: string; tone: 'danger' | 'primary'; busy: boolean }) {
  const [reason, setReason] = useState('')
  const missing = Boolean(reasonLabel && reasonRequired && reason.trim() === '')

  return (
    <div className="space-y-4">
      <div className="text-sm text-slate-700">{description}</div>
      {reasonLabel && (
        <Field label={reasonLabel} htmlFor="confirm-reason" required={reasonRequired}>
          <Textarea
            id="confirm-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            disabled={busy}
          />
        </Field>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Batal
        </Button>
        <Button
          variant={tone === 'danger' ? 'danger' : 'primary'}
          onClick={() => onConfirm(reason.trim())}
          loading={busy}
          disabled={missing}
        >
          {confirmLabel}
        </Button>
      </div>
    </div>
  )
}
