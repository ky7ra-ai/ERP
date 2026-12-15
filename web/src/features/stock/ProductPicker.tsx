import { useEffect, useId, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/form'
import { Spinner } from '@/components/ui/card'
import { useDebounced } from '@/lib/hooks'
import { useProductSearch, type ProductPick } from '@/features/stock/queries'

interface Props {
  onPick: (p: ProductPick) => void
  placeholder?: string
}

/**
 * Pencarian barang (nama / SKU / barcode). Pemindai barcode USB/Bluetooth mengetik kode lalu
 * menekan Enter: bila kode cocok persis dengan satu barang, barang itu langsung dipilih.
 */
export function ProductPicker({ onPick, placeholder = 'Cari nama, SKU, atau scan barcode' }: Props) {
  const [term, setTerm] = useState('')
  const [open, setOpen] = useState(false)
  const debounced = useDebounced(term, 250)
  const query = useProductSearch(debounced)
  const listId = useId()
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function away(e: MouseEvent) {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [])

  const results = term.trim() === '' ? [] : (query.data ?? [])
  const waiting = term.trim() !== '' && (term.trim() !== debounced.trim() || query.isFetching)

  function pick(p: ProductPick) {
    onPick(p)
    setTerm('')
    setOpen(false)
  }

  function onEnter() {
    const t = term.trim().toLowerCase()
    if (t === '' || term.trim() !== debounced.trim()) return
    const exact = results.filter((p) => p.barcode?.toLowerCase() === t || p.sku.toLowerCase() === t)
    const only = exact.length === 1 ? exact[0] : results.length === 1 ? results[0] : undefined
    if (only) pick(only)
  }

  return (
    <div ref={box} className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
      <Input
        type="search"
        role="combobox"
        aria-expanded={open && term.trim() !== ''}
        aria-controls={listId}
        aria-label="Cari barang"
        autoComplete="off"
        placeholder={placeholder}
        value={term}
        onChange={(e) => {
          setTerm(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            onEnter()
          } else if (e.key === 'Escape') setOpen(false)
        }}
        className="pl-9"
      />
      {open && term.trim() !== '' && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          {waiting && results.length === 0 && (
            <li className="flex items-center gap-2 px-3 py-3 text-sm text-slate-500">
              <Spinner className="size-4" /> Mencari…
            </li>
          )}
          {!waiting && results.length === 0 && <li className="px-3 py-3 text-sm text-slate-500">Barang tidak ditemukan.</li>}
          {results.map((p) => (
            <li key={p.id} role="option" aria-selected={false}>
              <button
                type="button"
                className="flex w-full flex-col items-start px-3 py-2 text-left hover:bg-brand-50 focus-visible:bg-brand-50"
                onClick={() => pick(p)}
              >
                <span className="text-sm font-medium text-slate-900">{p.name}</span>
                <span className="text-xs text-slate-500">
                  {p.sku}
                  {p.barcode ? ` · ${p.barcode}` : ''} · {p.baseUnitCode}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
