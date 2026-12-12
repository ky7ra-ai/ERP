import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Search, Truck, Users } from 'lucide-react'
import { useAccess } from '@/auth/auth-context'
import { supabase } from '@/lib/supabase'
import { PAGE_SIZE, pageRange, totalPages } from '@/lib/db'
import { formatRupiah } from '@/lib/format'
import { emptyToNull, parseDecimalId, sanitizeSearch } from '@/lib/parse'
import { toUserMessage } from '@/lib/errors'
import { useDebounced, useDocumentTitle } from '@/lib/hooks'
import { Button } from '@/components/ui/button'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { ConfirmDialog, Modal } from '@/components/ui/modal'
import { Card, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader } from '@/components/ui/card'
import { Pagination, Table, TableWrap, Td, Th } from '@/components/ui/table'
import { masterKey, useDeleteMaster, useSaveMaster, useToggleActive, useMasterToasts } from '@/features/master/crud'
import { ActiveBadge, RowActions, SearchBox } from '@/features/master/shared'

export type PartyKind = 'suppliers' | 'customers'

interface Party {
  id: string
  code: string
  name: string
  phone: string | null
  email: string | null
  address: string | null
  notes: string | null
  is_active: boolean
  contact_person?: string | null
  payment_term_days?: number
  credit_limit?: number
}

const COPY = {
  suppliers: {
    title: 'Supplier',
    singular: 'supplier',
    description: 'Pemasok barang Anda.',
    icon: Truck,
    manage: 'suppliers.manage' as const,
  },
  customers: {
    title: 'Pelanggan',
    singular: 'pelanggan',
    description: 'Pelanggan tetap dan pelanggan kredit.',
    icon: Users,
    manage: 'customers.manage' as const,
  },
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

const schema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .refine((v) => v === '' || /^[A-Z0-9._/-]{1,30}$/.test(v), 'Kode 1–30 karakter: huruf besar, angka, titik, garis, garis miring'),
    name: z.string().trim().min(1, 'Nama wajib diisi').max(120, 'Maksimal 120 karakter'),
    contactPerson: z.string().trim().max(120, 'Maksimal 120 karakter'),
    phone: z.string().trim().max(30, 'Maksimal 30 karakter'),
    email: z
      .string()
      .trim()
      .refine((v) => v === '' || EMAIL_RE.test(v), 'Format email tidak valid'),
    address: z.string().trim().max(300, 'Maksimal 300 karakter'),
    notes: z.string().trim().max(500, 'Maksimal 500 karakter'),
    paymentTerm: z.string().trim(),
    creditLimit: z.string().trim(),
  })
  .superRefine((v, ctx) => {
    if (v.paymentTerm !== '') {
      const n = parseDecimalId(v.paymentTerm)
      if (n === null || !Number.isInteger(n) || n < 0 || n > 365) {
        ctx.addIssue({ code: 'custom', path: ['paymentTerm'], message: 'Isi bilangan bulat 0–365' })
      }
    }
    if (v.creditLimit !== '') {
      const n = parseDecimalId(v.creditLimit)
      if (n === null || n < 0) {
        ctx.addIssue({ code: 'custom', path: ['creditLimit'], message: 'Isi angka, tidak boleh negatif' })
      }
    }
  })
type Values = z.infer<typeof schema>

function PartyForm({ kind, party, onClose }: { kind: PartyKind; party: Party | null; onClose: () => void }) {
  const save = useSaveMaster(kind)
  const t = useMasterToasts()
  const [error, setError] = useState<string | null>(null)
  const copy = COPY[kind]
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      code: party?.code ?? '',
      name: party?.name ?? '',
      contactPerson: party?.contact_person ?? '',
      phone: party?.phone ?? '',
      email: party?.email ?? '',
      address: party?.address ?? '',
      notes: party?.notes ?? '',
      paymentTerm: party?.payment_term_days != null ? String(party.payment_term_days) : '',
      creditLimit: party?.credit_limit != null ? String(party.credit_limit).replace('.', ',') : '',
    },
  })

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit(async (v) => {
        setError(null)
        const values: Record<string, unknown> = {
          name: v.name,
          phone: emptyToNull(v.phone),
          email: emptyToNull(v.email),
          address: emptyToNull(v.address),
          notes: emptyToNull(v.notes),
        }
        if (kind === 'suppliers') {
          values.contact_person = emptyToNull(v.contactPerson)
          values.payment_term_days = v.paymentTerm === '' ? 0 : parseDecimalId(v.paymentTerm)
        } else {
          values.credit_limit = v.creditLimit === '' ? 0 : parseDecimalId(v.creditLimit)
        }
        // Kode kosong → database membuat otomatis. Kode tidak dapat diubah setelah dibuat.
        if (!party) values.code = v.code
        try {
          await save.mutateAsync({ id: party?.id, values })
          t.ok(party ? `${copy.title} diperbarui` : `${copy.title} ditambahkan`)
          onClose()
        } catch (e) {
          setError(toUserMessage(e))
        }
      })}
    >
      {error && <Notice tone="error">{error}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Kode"
          htmlFor="party-code"
          error={errors.code?.message}
          hint={party ? 'Kode tidak dapat diubah.' : 'Kosongkan untuk kode otomatis.'}
        >
          <Input id="party-code" readOnly={Boolean(party)} invalid={Boolean(errors.code)} {...register('code')} />
        </Field>
        <Field label="Nama" htmlFor="party-name" error={errors.name?.message} required>
          <Input id="party-name" autoFocus invalid={Boolean(errors.name)} {...register('name')} />
        </Field>
        {kind === 'suppliers' && (
          <Field label="Kontak person" htmlFor="party-contact" error={errors.contactPerson?.message}>
            <Input id="party-contact" invalid={Boolean(errors.contactPerson)} {...register('contactPerson')} />
          </Field>
        )}
        <Field label="Telepon" htmlFor="party-phone" error={errors.phone?.message}>
          <Input id="party-phone" type="tel" inputMode="tel" invalid={Boolean(errors.phone)} {...register('phone')} />
        </Field>
        <Field label="Email" htmlFor="party-email" error={errors.email?.message}>
          <Input id="party-email" type="email" inputMode="email" invalid={Boolean(errors.email)} {...register('email')} />
        </Field>
        {kind === 'suppliers' ? (
          <Field
            label="Termin pembayaran (hari)"
            htmlFor="party-term"
            error={errors.paymentTerm?.message}
            hint="0 = tunai."
          >
            <Input id="party-term" inputMode="numeric" invalid={Boolean(errors.paymentTerm)} {...register('paymentTerm')} />
          </Field>
        ) : (
          <Field
            label="Batas kredit (Rp)"
            htmlFor="party-credit"
            error={errors.creditLimit?.message}
            hint="0 = tidak boleh berutang."
          >
            <Input id="party-credit" inputMode="decimal" invalid={Boolean(errors.creditLimit)} {...register('creditLimit')} />
          </Field>
        )}
      </div>
      <Field label="Alamat" htmlFor="party-address" error={errors.address?.message}>
        <Textarea id="party-address" invalid={Boolean(errors.address)} {...register('address')} />
      </Field>
      <Field label="Catatan" htmlFor="party-notes" error={errors.notes?.message}>
        <Textarea id="party-notes" invalid={Boolean(errors.notes)} {...register('notes')} />
      </Field>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
          Batal
        </Button>
        <Button type="submit" loading={save.isPending}>
          Simpan
        </Button>
      </div>
    </form>
  )
}

type StatusFilter = 'all' | 'active' | 'inactive'

export function PartyPage({ kind }: { kind: PartyKind }) {
  const copy = COPY[kind]
  useDocumentTitle(copy.title)
  const { can } = useAccess()
  const canManage = can(copy.manage)
  const t = useMasterToasts()
  const del = useDeleteMaster(kind)
  const toggle = useToggleActive(kind)

  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<Party | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Party | null>(null)
  const term = sanitizeSearch(useDebounced(search))

  const q = useQuery({
    queryKey: [...masterKey(kind), 'page', page, term, status],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const [from, to] = pageRange(page)
      let query = supabase
        .from(kind as 'suppliers')
        .select('*', { count: 'exact' })
        .order('name', { ascending: true })
        .range(from, to)
      if (term) query = query.or(`name.ilike.%${term}%,code.ilike.%${term}%,phone.ilike.%${term}%`)
      if (status !== 'all') query = query.eq('is_active', status === 'active')
      const { data, count, error } = await query
      if (error) throw error
      return { rows: (data ?? []) as unknown as Party[], count: count ?? 0 }
    },
  })

  const rows = q.data?.rows ?? []
  const count = q.data?.count ?? 0
  const pages = totalPages(count)
  const filtering = term !== '' || status !== 'all'

  let body
  if (q.isPending) body = <LoadingBlock />
  else if (q.isError) body = <ErrorState error={q.error} onRetry={() => void q.refetch()} />
  else if (rows.length === 0)
    body = filtering ? (
      <EmptyState icon={Search} title="Tidak ada hasil" description="Ubah kata kunci atau filter status." />
    ) : (
      <EmptyState
        icon={copy.icon}
        title={`Belum ada ${copy.singular}`}
        description={canManage ? `Tambahkan ${copy.singular} pertama Anda.` : undefined}
        action={
          canManage ? (
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" aria-hidden />
              Tambah {copy.singular}
            </Button>
          ) : undefined
        }
      />
    )
  else
    body = (
      <>
        <TableWrap>
          <Table>
            <thead>
              <tr>
                <Th>Kode</Th>
                <Th>Nama</Th>
                <Th>Kontak</Th>
                <Th className="text-right">{kind === 'suppliers' ? 'Termin' : 'Batas kredit'}</Th>
                <Th>Status</Th>
                {canManage && <Th className="text-right">Aksi</Th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <Td className="font-mono text-xs font-semibold whitespace-nowrap">{p.code}</Td>
                  <Td>
                    <p className="font-medium">{p.name}</p>
                    {p.contact_person && <p className="text-xs text-slate-500">{p.contact_person}</p>}
                  </Td>
                  <Td>
                    <p>{p.phone ?? '—'}</p>
                    {p.email && <p className="text-xs text-slate-500">{p.email}</p>}
                  </Td>
                  <Td className="text-right tabular-nums">
                    {kind === 'suppliers'
                      ? p.payment_term_days
                        ? `${p.payment_term_days} hari`
                        : 'Tunai'
                      : formatRupiah(p.credit_limit ?? 0)}
                  </Td>
                  <Td>
                    <ActiveBadge active={p.is_active} />
                  </Td>
                  {canManage && (
                    <Td>
                      <RowActions
                        name={p.name}
                        active={p.is_active}
                        canManage={canManage}
                        busy={toggle.isPending}
                        onEdit={() => setEditing(p)}
                        onToggle={() =>
                          void toggle
                            .mutateAsync(p)
                            .then(() => t.ok(p.is_active ? `${copy.title} dinonaktifkan` : `${copy.title} diaktifkan`))
                            .catch((e) => t.fail('Gagal mengubah status', e))
                        }
                        onDelete={() => setDeleting(p)}
                      />
                    </Td>
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
        <Pagination page={page} pageCount={pages} total={count} pageSize={PAGE_SIZE} onPageChange={setPage} />
      </>
    )

  return (
    <div>
      <PageHeader
        title={copy.title}
        description={copy.description}
        actions={
          canManage && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" aria-hidden />
              Tambah {copy.singular}
            </Button>
          )
        }
      />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-3">
          <SearchBox
            value={search}
            onChange={(v) => {
              setSearch(v)
              setPage(1)
            }}
            placeholder={`Cari nama, kode, atau telepon…`}
          />
          <Select
            aria-label="Filter status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as StatusFilter)
              setPage(1)
            }}
            className="w-auto"
          >
            <option value="all">Semua status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </Select>
        </div>
        {body}
      </Card>

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing && editing !== 'new' ? `Ubah ${copy.singular}` : `Tambah ${copy.singular}`}
        size="lg"
      >
        <PartyForm kind={kind} party={editing && editing !== 'new' ? editing : null} onClose={() => setEditing(null)} />
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={`Hapus ${copy.singular}?`}
        description={
          deleting ? (
            <>
              <strong>{deleting.name}</strong> akan dihapus permanen. Bila sudah dipakai pada transaksi, penghapusan
              ditolak — gunakan <em>Nonaktifkan</em> sebagai gantinya.
            </>
          ) : null
        }
        confirmLabel="Hapus"
        busy={del.isPending}
        onConfirm={async () => {
          if (!deleting) return
          try {
            await del.mutateAsync(deleting.id)
            t.ok(`${copy.title} dihapus`)
          } catch (e) {
            t.fail('Gagal menghapus', e)
          } finally {
            setDeleting(null)
          }
        }}
      />
    </div>
  )
}

export function SuppliersPage() {
  return <PartyPage kind="suppliers" />
}

export function CustomersPage() {
  return <PartyPage kind="customers" />
}
