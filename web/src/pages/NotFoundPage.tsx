import { Link } from 'react-router-dom'
import { SearchX } from 'lucide-react'
import { EmptyState } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { useDocumentTitle } from '@/lib/hooks'

export function NotFoundPage() {
  useDocumentTitle('Halaman tidak ditemukan')
  return (
    <EmptyState
      icon={SearchX}
      title="Halaman tidak ditemukan"
      description="Alamat yang Anda buka tidak ada atau sudah dipindahkan."
      action={
        <Link to="/">
          <Button variant="secondary">Kembali ke dashboard</Button>
        </Link>
      }
    />
  )
}
