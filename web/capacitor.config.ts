import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'id.edison.bm',
  appName: 'EDISON',
  webDir: 'dist',
  server: {
    // Aplikasi dimuat dari https://localhost di dalam WebView; tidak ada lalu lintas cleartext.
    androidScheme: 'https',
  },
}

export default config
