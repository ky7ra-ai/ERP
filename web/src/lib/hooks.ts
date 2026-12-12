import { useEffect, useState } from 'react'

/** Menunda perubahan nilai (mis. kata kunci pencarian) agar tidak memicu query di tiap ketukan. */
export function useDebounced<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), delayMs)
    return () => window.clearTimeout(t)
  }, [value, delayMs])
  return debounced
}

/** Mengatur judul tab browser. */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    const previous = document.title
    document.title = `${title} · EDISON`
    return () => {
      document.title = previous
    }
  }, [title])
}
