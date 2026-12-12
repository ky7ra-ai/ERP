import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { useAccess } from '@/auth/auth-context'
import { supabase } from '@/lib/supabase'
import { emptyToNull } from '@/lib/parse'
import { toUserMessage } from '@/lib/errors'
import { useDocumentTitle } from '@/lib/hooks'
import { Button } from '@/components/ui/button'
import { Card, ErrorState, LoadingBlock, Notice, PageHeader } from '@/components/ui/card'
import { Field, Input, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import type { Tables } from '@/types/database'

type Company = Tables<'companies'>

const schema = z.object({
  name: z.string().trim().min(1, 'Nama usaha wajib diisi').max(150, 'Maksimal 150 karakter'),
  legal_name: z.string().trim().max(200, 'Maksimal 200 karakter'),
  npwp: z.string().trim().max(30, 'Maksimal 30 karakter'),
  phone: z.string().trim().max(30, 'Maksimal 30 karakter'),
  email: z
    .string()
    .trim()
    .max(150, 'Maksimal 150 karakter')
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Format email tidak valid'),
  address: z.string().trim().max(500, 'Maksimal 500 karakter'),
})
type Values = z.infer<typeof schema>

const companyKey = ['company'] as const

function CompanyForm({ company, canManage }: { company: Company; canManage: boolean }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const { refresh } = useAccess()
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: company.name,
      legal_name: company.legal_name ?? '',
      npwp: company.npwp ?? '',
      phone: company.phone ?? '',
      email: company.email ?? '',
      address: company.address ?? '',
    },
  })

  const save = useMutation({
    mutationFn: async (v: Values) => {
      const { data, error } = await supabase
        .from('companies')
        .update({
          name: v.name,
          legal_name: emptyToNull(v.legal_name),
          npwp: emptyToNull(v.npwp),
          phone: emptyToNull(v.phone),
          email: emptyToNull(v.email),
          address: emptyToNull(v.address),
        })
        .eq('id', company.id)
        .select('id')
      if (error) throw error
      if (data.length === 0) throw new Error('Perubahan ditolak: Anda tidak berwenang mengubah data perusahaan.')
    },
    onSuccess: async (_d, v) => {
      reset(v)
      await queryClient.invalidateQueries({ queryKey: companyKey })
      await refresh() // nama perusahaan tampil di header
      toast.success('Data perusahaan tersimpan')
    },
    onError: (e) => toast.error('Gagal menyimpan', toUserMessage(e)),
  })

  const off = !canManage
  return (
    <form noValidate onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-5">
      <Card className="p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nama usaha" htmlFor="co-name" required error={errors.name?.message} className="sm:col-span-2">
            <Input id="co-name" invalid={!!errors.name} disabled={off} {...register('name')} />
          </Field>
          <Field label="Nama badan hukum" htmlFor="co-legal" error={errors.legal_name?.message} hint="Untuk dokumen resmi, jika berbeda.">
            <Input id="co-legal" invalid={!!errors.legal_name} disabled={off} {...register('legal_name')} />
          </Field>
          <Field label="NPWP" htmlFor="co-npwp" error={errors.npwp?.message}>
            <Input id="co-npwp" invalid={!!errors.npwp} disabled={off} {...register('npwp')} />
          </Field>
          <Field label="Telepon" htmlFor="co-phone" error={errors.phone?.message}>
            <Input id="co-phone" type="tel" invalid={!!errors.phone} disabled={off} {...register('phone')} />
          </Field>
          <Field label="Email" htmlFor="co-email" error={errors.email?.message}>
            <Input id="co-email" type="email" invalid={!!errors.email} disabled={off} {...register('email')} />
          </Field>
          <Field label="Alamat" htmlFor="co-address" error={errors.address?.message} className="sm:col-span-2">
            <Textarea id="co-address" invalid={!!errors.address} disabled={off} {...register('address')} />
          </Field>
          <Field label="Mata uang" htmlFor="co-currency" hint="Ditetapkan saat perusahaan dibuat.">
            <Input id="co-currency" value={company.currency} readOnly disabled />
          </Field>
          <Field label="Zona waktu" htmlFor="co-tz" hint="Ditetapkan saat perusahaan dibuat.">
            <Input id="co-tz" value={company.timezone} readOnly disabled />
          </Field>
        </div>
      </Card>
      {canManage && (
        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={!isDirty || save.isPending} onClick={() => reset()}>
            Batalkan perubahan
          </Button>
          <Button type="submit" loading={save.isPending} disabled={!isDirty}>
            Simpan
          </Button>
        </div>
      )}
    </form>
  )
}

export function CompanyPage() {
  useDocumentTitle('Perusahaan')
  const { access, can } = useAccess()
  const canManage = can('settings.manage')

  const company = useQuery({
    queryKey: companyKey,
    queryFn: async () => {
      const { data, error } = await supabase.from('companies').select('*').eq('id', access.companyId).maybeSingle()
      if (error) throw error
      return data
    },
  })

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Perusahaan" description="Identitas usaha yang tampil pada dokumen dan laporan." />
      {!canManage && <Notice tone="info">Anda hanya dapat melihat data perusahaan.</Notice>}
      {company.isPending ? (
        <LoadingBlock />
      ) : company.error ? (
        <ErrorState error={company.error} onRetry={() => void company.refetch()} />
      ) : company.data ? (
        // Dipasang ulang bila data dari server berubah agar isian formulir selalu sinkron.
        <CompanyForm key={company.dataUpdatedAt} company={company.data} canManage={canManage} />
      ) : (
        <ErrorState error={new Error('Data perusahaan tidak ditemukan.')} />
      )}
    </div>
  )
}
