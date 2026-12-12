/** Format tampilan: Rupiah, angka, tanggal DD/MM/YYYY, zona waktu Asia/Jakarta. */

const TZ = 'Asia/Jakarta'

const idr0 = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
})
const idr2 = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const num = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 4 })

const dateTimeParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function isValidNumber(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

export function formatRupiah(value: number | null | undefined): string {
  if (!isValidNumber(value)) return '—'
  return Number.isInteger(value) ? idr0.format(value) : idr2.format(value)
}

export function formatNumber(value: number | null | undefined): string {
  if (!isValidNumber(value)) return '—'
  return num.format(value)
}

function partsOf(iso: string): Record<string, string> | null {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const out: Record<string, string> = {}
  for (const p of dateTimeParts.formatToParts(d)) out[p.type] = p.value
  return out
}

/** "11/12/2026 15:57" (Asia/Jakarta) */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const p = partsOf(iso)
  if (!p) return '—'
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`
}

/** "11/12/2026" (Asia/Jakarta) dari timestamp */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const p = partsOf(iso)
  if (!p) return '—'
  return `${p.day}/${p.month}/${p.year}`
}

/** Untuk kolom bertipe date ("2026-12-11") tanpa pergeseran zona waktu. */
export function formatDateOnly(ymd: string | null | undefined): string {
  if (!ymd) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—'
}

/** Angka → teks untuk kolom input (koma desimal). */
export function toInputNumber(value: number | null | undefined): string {
  if (!isValidNumber(value)) return ''
  return String(value).replace('.', ',')
}
