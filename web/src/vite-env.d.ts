/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  readonly VITE_ENABLE_SIGNUP?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** Diisi saat build lewat `define` di vite.config.ts. */
declare const __APP_BUILD__: string
