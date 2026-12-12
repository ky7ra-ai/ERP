import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ImagePlus, Star, Trash2 } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { toUserMessage } from '@/lib/errors'
import { useAccess } from '@/auth/auth-context'
import { Badge, Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/modal'
import { useToast } from '@/components/ui/toast-context'
import { buildImagePath, validateImageFile } from '@/features/products/image-utils'
import { productsKey, type ProductDetail } from '@/features/products/queries'
import { IMAGE_BUCKET, IMAGE_TYPES } from '@/features/products/types'

type Img = ProductDetail['images'][number]

const MAX_IMAGES = 8

export function ImagesPanel({ productId, images, canEdit }: { productId: string; images: Img[]; canEdit: boolean }) {
  const { access } = useAccess()
  const queryClient = useQueryClient()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const [deleting, setDeleting] = useState<Img | null>(null)

  const paths = images.map((i) => i.storage_path)
  const urls = useQuery({
    queryKey: ['product-image-urls', paths.join('|')],
    enabled: paths.length > 0,
    staleTime: 30 * 60_000, // URL bertanda tangan berlaku 1 jam
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(IMAGE_BUCKET).createSignedUrls(paths, 3600)
      if (error) throw error
      return new Map(data.map((d) => [d.path ?? '', d.signedUrl]))
    },
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: productsKey })

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const problems: string[] = []
      let added = 0
      let hasPrimary = images.some((i) => i.is_primary)
      let order = images.reduce((m, i) => Math.max(m, i.sort_order), -1) + 1
      let count = images.length

      for (const file of files) {
        const invalid = validateImageFile(file)
        if (invalid) {
          problems.push(invalid)
          continue
        }
        if (count >= MAX_IMAGES) {
          problems.push(`${file.name}: maksimal ${MAX_IMAGES} foto per produk.`)
          continue
        }
        const path = buildImagePath(access.companyId, productId, file.type, crypto.randomUUID())
        const up = await supabase.storage.from(IMAGE_BUCKET).upload(path, file, { contentType: file.type, upsert: false })
        if (up.error) {
          problems.push(`${file.name}: ${toUserMessage(up.error, 'gagal diunggah')}`)
          continue
        }
        const ins = await supabase.from('product_images').insert({
          company_id: access.companyId,
          product_id: productId,
          storage_path: path,
          is_primary: !hasPrimary,
          sort_order: order,
        })
        if (ins.error) {
          // Bersihkan berkas yatim agar tidak menumpuk di penyimpanan.
          await supabase.storage.from(IMAGE_BUCKET).remove([path])
          problems.push(`${file.name}: ${toUserMessage(ins.error, 'gagal disimpan')}`)
          continue
        }
        hasPrimary = true
        order += 1
        count += 1
        added += 1
      }
      return { added, problems }
    },
    onSettled: () => void refresh(),
    onSuccess: ({ added, problems }) => {
      if (added > 0) toast.success(`${added} foto ditambahkan`)
      if (problems.length > 0) toast.error('Sebagian foto gagal', problems.join('\n'))
    },
    onError: (e) => toast.error('Gagal mengunggah foto', toUserMessage(e)),
  })

  const makePrimary = useMutation({
    mutationFn: async (img: Img) => {
      // Indeks unik hanya mengizinkan satu foto utama: lepas yang lama dahulu.
      const off = await supabase.from('product_images').update({ is_primary: false }).eq('product_id', productId).eq('is_primary', true)
      if (off.error) throw off.error
      const on = await supabase.from('product_images').update({ is_primary: true }).eq('id', img.id).select('id')
      if (on.error) throw on.error
      if (on.data.length === 0) throw new Error('Foto tidak ditemukan atau Anda tidak berwenang.')
    },
    onSettled: () => void refresh(),
    onSuccess: () => toast.success('Foto utama diubah'),
    onError: (e) => toast.error('Gagal mengubah foto utama', toUserMessage(e)),
  })

  const remove = useMutation({
    mutationFn: async (img: Img) => {
      const del = await supabase.from('product_images').delete().eq('id', img.id).select('id')
      if (del.error) throw del.error
      if (del.data.length === 0) throw new Error('Foto tidak ditemukan atau Anda tidak berwenang.')
      // Berkas dihapus setelah baris; bila gagal hanya meninggalkan berkas yatim yang tak terlihat.
      await supabase.storage.from(IMAGE_BUCKET).remove([img.storage_path])
      if (img.is_primary) {
        const next = images.find((i) => i.id !== img.id)
        if (next) await supabase.from('product_images').update({ is_primary: true }).eq('id', next.id)
      }
    },
    onSettled: () => {
      setDeleting(null)
      void refresh()
    },
    onSuccess: () => toast.success('Foto dihapus'),
    onError: (e) => toast.error('Gagal menghapus foto', toUserMessage(e)),
  })

  const busy = upload.isPending || makePrimary.isPending || remove.isPending

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Foto produk</h2>
          <p className="mt-0.5 text-xs text-slate-500">JPG, PNG, atau WebP, maks. 2 MB per foto, hingga {MAX_IMAGES} foto.</p>
        </div>
        {canEdit && (
          <>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept={Object.keys(IMAGE_TYPES).join(',')}
              className="sr-only"
              aria-label="Pilih foto produk"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? [])
                if (files.length > 0) upload.mutate(files)
                e.target.value = ''
              }}
            />
            <Button variant="secondary" onClick={() => fileRef.current?.click()} loading={upload.isPending} disabled={busy}>
              <ImagePlus className="size-4" aria-hidden />
              Tambah foto
            </Button>
          </>
        )}
      </div>

      {images.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500">Belum ada foto.</p>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {images.map((img) => {
            const url = urls.data?.get(img.storage_path)
            return (
              <li key={img.id} className="overflow-hidden rounded-lg border border-slate-200">
                <div className="relative aspect-square bg-slate-100">
                  {url ? (
                    <img src={url} alt="Foto produk" loading="lazy" className="size-full object-cover" />
                  ) : (
                    <div className="flex size-full items-center justify-center text-xs text-slate-400">
                      {urls.isError ? 'Gagal memuat' : 'Memuat…'}
                    </div>
                  )}
                  {img.is_primary && (
                    <Badge tone="amber" className="absolute top-2 left-2">
                      Utama
                    </Badge>
                  )}
                </div>
                {canEdit && (
                  <div className="flex items-center justify-between gap-1 p-1.5">
                    <Button variant="ghost" size="sm" disabled={busy || img.is_primary} onClick={() => makePrimary.mutate(img)}>
                      <Star className="size-4" aria-hidden />
                      Utama
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-600 hover:bg-red-50"
                      disabled={busy}
                      onClick={() => setDeleting(img)}
                      aria-label="Hapus foto"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
        title="Hapus foto?"
        description="Foto akan dihapus permanen dari produk ini."
        confirmLabel="Hapus"
        busy={remove.isPending}
      />
    </Card>
  )
}
