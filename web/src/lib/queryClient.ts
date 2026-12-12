import { QueryClient } from '@tanstack/react-query'

function shouldRetry(failureCount: number, error: unknown): boolean {
  const e = error as { status?: unknown; code?: unknown } | null
  const status = typeof e?.status === 'number' ? e.status : 0
  // Jangan mengulang galat klien (izin, validasi, tidak ditemukan).
  if (status >= 400 && status < 500) return false
  if (typeof e?.code === 'string' && /^(2|4)/.test(e.code)) return false
  return failureCount < 2
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: shouldRetry,
    },
    mutations: { retry: false },
  },
})
