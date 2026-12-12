import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { env } from '@/lib/env'

const rootEl = document.getElementById('root')
if (!rootEl) throw new Error('Elemen #root tidak ditemukan')
const root = createRoot(rootEl)

async function start() {
  // Konfigurasi salah (mis. kunci rahasia terpasang) → jangan memuat aplikasi sama sekali.
  if (env.errors.length > 0) {
    root.render(
      <div className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
        <h1 className="text-lg font-semibold text-red-700">Konfigurasi aplikasi bermasalah</h1>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-800">
          {env.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-slate-600">
          Perbaiki berkas <code>web/.env</code> (lihat <code>web/.env.example</code>) lalu muat ulang.
        </p>
      </div>,
    )
    return
  }

  const { App } = await import('@/App')
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void start()
