import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { supabase } from '@/lib/supabase'
import { toUserMessage } from '@/lib/errors'
import { useAuth } from '@/auth/auth-context'
import { useDocumentTitle } from '@/lib/hooks'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/form'
import { Notice } from '@/components/ui/card'
import { CenteredCard } from '@/components/layout/Brand'

const schema = z.object({
  companyName: z.string().trim().min(2, 'Nama perusahaan wajib diisi').max(120, 'Maksimal 120 karakter'),
  fullName: z.string().trim().min(2, 'Nama lengkap wajib diisi').max(120, 'Maksimal 120 karakter'),
})
type Values = z.infer<typeof schema>

interface SetupPageProps {
  defaultName: string
  onDone: () => Promise<void>
}

/** Tampil sekali: akun pertama menyiapkan perusahaan dan otomatis menjadi OWNER. */
export function SetupPage({ defaultName, onDone }: SetupPageProps) {
  useDocumentTitle('Siapkan perusahaan')
  const { signOut } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { companyName: '', fullName: defaultName },
  })

  return (
    <CenteredCard>
      <h1 className="text-lg font-semibold text-slate-900">Siapkan perusahaan Anda</h1>
      <p className="mt-1 text-sm text-slate-600">
        Langkah satu kali. Anda akan menjadi Pemilik, dan sistem membuat cabang pusat, role bawaan
        (Pemilik, Admin, Kasir, Gudang), serta pengaturan awal.
      </p>
      <form
        noValidate
        className="mt-6 space-y-4"
        onSubmit={handleSubmit(async (v) => {
          setError(null)
          const { error: rpcError } = await supabase.rpc('setup_first_company', {
            p_company_name: v.companyName.trim(),
            p_full_name: v.fullName.trim(),
          })
          if (rpcError) {
            setError(toUserMessage(rpcError, 'Gagal menyiapkan perusahaan. Coba lagi.'))
            return
          }
          await onDone()
        })}
      >
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="Nama perusahaan" htmlFor="setup-company" error={errors.companyName?.message} required>
          <Input id="setup-company" autoFocus invalid={Boolean(errors.companyName)} {...register('companyName')} />
        </Field>
        <Field label="Nama Anda" htmlFor="setup-name" error={errors.fullName?.message} required>
          <Input id="setup-name" autoComplete="name" invalid={Boolean(errors.fullName)} {...register('fullName')} />
        </Field>
        <Button type="submit" className="w-full" loading={isSubmitting}>
          Buat perusahaan
        </Button>
      </form>
      <Button variant="ghost" className="mt-2 w-full" onClick={() => void signOut()} disabled={isSubmitting}>
        Keluar
      </Button>
    </CenteredCard>
  )
}
