import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrapAs } from '@/lib/db'
import { useAccess } from '@/auth/auth-context'
import { useToast } from '@/components/ui/toast-context'
import { toUserMessage } from '@/lib/errors'

export type MasterTable =
  | 'units'
  | 'categories'
  | 'brands'
  | 'warehouses'
  | 'warehouse_locations'
  | 'suppliers'
  | 'customers'

/** Awalan kunci query; semua query master data satu tabel berbagi awalan ini agar mudah di-invalidate. */
export function masterKey(table: MasterTable) {
  return ['master', table] as const
}

// Nama tabel dinamis tidak dapat dipetakan ke tipe tabel tunggal oleh klien bertipe; bentuk
// baris dinyatakan oleh pemanggil (generic T) dan isian ditulis sebagai Record.
function table(name: MasterTable) {
  return supabase.from(name as 'units')
}

const NO_ROWS = 'Data tidak ditemukan atau Anda tidak berwenang mengubahnya.'

/** Memuat seluruh baris (tabel kecil: satuan, merek, kategori, gudang). */
export function useMasterList<T>(name: MasterTable, orderColumn: string) {
  return useQuery({
    queryKey: [...masterKey(name), 'all'],
    queryFn: async () =>
      unwrapAs<T[]>(await table(name).select('*').order(orderColumn, { ascending: true }).limit(2000)),
  })
}

export function useSaveMaster(name: MasterTable) {
  const queryClient = useQueryClient()
  const { access } = useAccess()
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: Record<string, unknown> }) => {
      if (id) {
        const rows = unwrapAs<unknown[]>(await table(name).update(values as never).eq('id', id).select('id'))
        if (rows.length === 0) throw new Error(NO_ROWS)
      } else {
        const rows = unwrapAs<unknown[]>(
          await table(name)
            .insert({ ...values, company_id: access.companyId } as never)
            .select('id'),
        )
        if (rows.length === 0) throw new Error(NO_ROWS)
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: masterKey(name) }),
  })
}

export function useDeleteMaster(name: MasterTable) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const rows = unwrapAs<unknown[]>(await table(name).delete().eq('id', id).select('id'))
      if (rows.length === 0) throw new Error(NO_ROWS)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: masterKey(name) }),
  })
}

export function useToggleActive(name: MasterTable) {
  const save = useSaveMaster(name)
  return {
    ...save,
    mutateAsync: (row: { id: string; is_active: boolean }) =>
      save.mutateAsync({ id: row.id, values: { is_active: !row.is_active } }),
  }
}

/** Pembungkus kecil agar semua halaman master melaporkan hasil simpan/hapus/ubah dengan cara sama. */
export function useMasterToasts() {
  const toast = useToast()
  return {
    ok: (message: string) => toast.success(message),
    fail: (title: string, e: unknown) => toast.error(title, toUserMessage(e)),
  }
}
