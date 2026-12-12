import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { toUserMessage } from '@/lib/errors'
import { useAccess } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'
import { Notice } from '@/components/ui/card'
import { Table, TableWrap, Td, Th } from '@/components/ui/table'
import { useToast } from '@/components/ui/toast-context'
import {
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  mapSheetToImport,
  translateImportErrors,
  type ImportRowError,
  type MappedImport,
} from '@/features/products/excel-schema'
import { parseImportReport, type ImportReport } from '@/features/products/import-report'
import { downloadImportTemplate } from '@/features/products/export'
import { productsKey } from '@/features/products/queries'
import type { Json } from '@/types/database'

type Stage =
  | { name: 'pick' }
  | { name: 'checking'; fileName: string }
  | { name: 'review'; fileName: string; mapped: MappedImport; report: ImportReport; errors: ImportRowError[] }
  | { name: 'applying'; fileName: string }
  | { name: 'done'; report: ImportReport }

const SHOWN_ERRORS = 100

function ImportBody({ onClose }: { onClose: () => void }) {
  const { can } = useAccess()
  const canViewCost = can('inventory.view_cost')
  const queryClient = useQueryClient()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<Stage>({ name: 'pick' })
  const [error, setError] = useState<string | null>(null)

  async function callImport(rows: Record<string, string>[], dryRun: boolean): Promise<ImportReport> {
    const { data, error: rpcError } = await supabase.rpc('import_products', {
      p_rows: rows as unknown as Json,
      p_dry_run: dryRun,
    })
    if (rpcError) throw rpcError
    return parseImportReport(data)
  }

  async function handleFile(file: File) {
    setError(null)
    if (!/\.xlsx$/i.test(file.name)) {
      setError('Berkas harus berformat .xlsx (Excel). Simpan ulang dari Excel sebagai "Excel Workbook".')
      return
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setError(`Ukuran berkas maksimal ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`)
      return
    }
    setStage({ name: 'checking', fileName: file.name })
    try {
      // Pustaka Excel dimuat saat dibutuhkan agar tidak membebani bundel awal.
      const { readSheet } = await import('read-excel-file/universal-single-thread')
      const sheet = await readSheet(file)
      const mapped = mapSheetToImport(sheet, canViewCost)
      if (mapped.missingRequired.length > 0) {
        throw new Error(`Kolom wajib tidak ditemukan: ${mapped.missingRequired.join(', ')}. Unduh templat untuk melihat format.`)
      }
      if (mapped.rows.length === 0) throw new Error('Tidak ada baris data pada lembar pertama berkas.')
      if (mapped.rows.length > MAX_IMPORT_ROWS) {
        throw new Error(`Maksimal ${MAX_IMPORT_ROWS} baris per impor (berkas berisi ${mapped.rows.length}). Pecah menjadi beberapa berkas.`)
      }
      const report = await callImport(mapped.rows, true)
      setStage({
        name: 'review',
        fileName: file.name,
        mapped,
        report,
        errors: translateImportErrors(report.errors, mapped.sourceRows),
      })
    } catch (e) {
      setStage({ name: 'pick' })
      setError(e instanceof Error && /Kolom wajib|Tidak ada baris|Maksimal/.test(e.message) ? e.message : toUserMessage(e, 'Berkas tidak dapat dibaca. Pastikan berkas .xlsx yang valid.'))
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function apply(mapped: MappedImport, fileName: string) {
    setError(null)
    setStage({ name: 'applying', fileName })
    try {
      const report = await callImport(mapped.rows, false)
      if (!report.applied) throw new Error('Impor tidak diterapkan oleh server. Periksa kembali berkas Anda.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: productsKey }),
        // Impor dapat membuat kategori/merek/satuan baru.
        queryClient.invalidateQueries({ queryKey: ['master'] }),
      ])
      toast.success('Impor selesai', `${report.inserted} produk baru, ${report.updated} diperbarui.`)
      setStage({ name: 'done', report })
    } catch (e) {
      setError(toUserMessage(e, 'Impor gagal. Tidak ada data yang tersimpan.'))
      setStage({ name: 'pick' })
    }
  }

  return (
    <div className="space-y-4">
      {error && <Notice tone="error">{error}</Notice>}

      {stage.name === 'pick' && (
        <>
          <Notice tone="info">
            Impor memakai lembar pertama. <strong>Semua-atau-tidak-sama-sekali</strong>: bila ada satu baris salah, tidak
            ada data yang disimpan. Sel kosong pada produk lama tidak mengubah nilai yang ada. Stok awal tidak
            diimpor di sini.
          </Notice>
          <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-slate-300 px-6 py-10 text-center">
            <FileSpreadsheet className="size-8 text-slate-400" aria-hidden />
            <p className="text-sm text-slate-700">Pilih berkas Excel (.xlsx), maksimal {MAX_IMPORT_BYTES / 1024 / 1024} MB dan {MAX_IMPORT_ROWS} baris.</p>
            <input
              ref={fileRef}
              id="import-file"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void handleFile(f)
              }}
            />
            <label
              htmlFor="import-file"
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-brand-500 px-4 text-sm font-medium text-slate-950 hover:bg-brand-400 has-[:focus-visible]:outline-2"
            >
              <Upload className="size-4" aria-hidden />
              Pilih berkas
            </label>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void downloadImportTemplate(canViewCost).catch((e) => toast.error('Gagal membuat templat', toUserMessage(e)))}
          >
            <Download className="size-4" aria-hidden />
            Unduh templat
          </Button>
        </>
      )}

      {stage.name === 'checking' && (
        <p role="status" className="py-10 text-center text-sm text-slate-600">
          Memeriksa <strong>{stage.fileName}</strong>…
        </p>
      )}

      {stage.name === 'applying' && (
        <p role="status" className="py-10 text-center text-sm text-slate-600">
          Menerapkan impor <strong>{stage.fileName}</strong>… jangan tutup halaman.
        </p>
      )}

      {stage.name === 'review' && (
        <>
          <p className="text-sm text-slate-700">
            Berkas <strong>{stage.fileName}</strong> — {stage.mapped.rows.length} baris data.
          </p>
          {stage.mapped.ignoredHeaders.length > 0 && (
            <Notice tone="warning">Kolom diabaikan: {stage.mapped.ignoredHeaders.join(', ')}.</Notice>
          )}
          {stage.errors.length === 0 ? (
            <>
              <Notice tone="success">
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="size-4" aria-hidden />
                  Siap diimpor: <strong>{stage.report.inserted}</strong> produk baru dan <strong>{stage.report.updated}</strong> diperbarui.
                </span>
              </Notice>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setStage({ name: 'pick' })}>
                  Pilih berkas lain
                </Button>
                <Button onClick={() => void apply(stage.mapped, stage.fileName)}>Terapkan impor</Button>
              </div>
            </>
          ) : (
            <>
              <Notice tone="error">
                Ditemukan <strong>{stage.errors.length}</strong> baris bermasalah. Perbaiki di Excel lalu pilih berkas lagi. Tidak ada data
                yang disimpan.
              </Notice>
              <TableWrap className="max-h-72 rounded-lg border border-slate-200">
                <Table>
                  <thead>
                    <tr>
                      <Th>Baris</Th>
                      <Th>SKU</Th>
                      <Th>Masalah</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {stage.errors.slice(0, SHOWN_ERRORS).map((e) => (
                      <tr key={`${e.row}-${e.sku}`}>
                        <Td className="tabular-nums">{e.row}</Td>
                        <Td className="font-mono text-xs">{e.sku || '—'}</Td>
                        <Td>{e.messages.join('; ')}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableWrap>
              {stage.errors.length > SHOWN_ERRORS && (
                <p className="text-xs text-slate-500">Menampilkan {SHOWN_ERRORS} dari {stage.errors.length} baris bermasalah.</p>
              )}
              <div className="flex justify-end">
                <Button variant="secondary" onClick={() => setStage({ name: 'pick' })}>
                  Pilih berkas lain
                </Button>
              </div>
            </>
          )}
        </>
      )}

      {stage.name === 'done' && (
        <>
          <Notice tone="success">
            Impor selesai: <strong>{stage.report.inserted}</strong> produk baru, <strong>{stage.report.updated}</strong> diperbarui.
          </Notice>
          <div className="flex justify-end">
            <Button onClick={onClose}>Selesai</Button>
          </div>
        </>
      )}
    </div>
  )
}

export function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Impor produk dari Excel" size="lg">
      <ImportBody onClose={onClose} />
    </Modal>
  )
}
