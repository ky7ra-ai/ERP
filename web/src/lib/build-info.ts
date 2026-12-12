/** Penanda build (commit + waktu). Tidak ada saat dijalankan di bawah Vitest, jadi dijaga dengan typeof. */
export const BUILD_LABEL: string = typeof __APP_BUILD__ === 'undefined' ? 'dev' : __APP_BUILD__
