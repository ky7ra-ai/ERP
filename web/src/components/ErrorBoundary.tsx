import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'

interface State {
  failed: boolean
}

/** Penangkap galat render terakhir: mencegah layar putih dan menawarkan muat ulang. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Galat tak tertangani:', error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-slate-50 px-6 text-center">
        <div className="rounded-full bg-red-50 p-3">
          <AlertTriangle className="size-6 text-red-600" aria-hidden />
        </div>
        <h1 className="text-lg font-semibold text-slate-900">Terjadi kesalahan tak terduga</h1>
        <p className="max-w-md text-sm text-slate-600">
          Aplikasi mengalami masalah. Muat ulang halaman; bila berulang, hubungi administrator.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-2 h-10 rounded-md bg-brand-500 px-4 text-sm font-medium text-slate-950 hover:bg-brand-400"
        >
          Muat ulang
        </button>
      </div>
    )
  }
}
