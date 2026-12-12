import { env } from '@/lib/env'

const stamp: string = typeof __APP_BUILD__ === 'undefined' ? 'dev' : __APP_BUILD__

/** Penanda build (commit + waktu + panjang kunci). Tidak ada `__APP_BUILD__` di bawah Vitest, jadi dijaga dengan typeof. */
export const BUILD_LABEL: string = `${stamp} · kunci ${env.publishableKey.length}`
