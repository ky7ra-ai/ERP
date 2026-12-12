import { useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAuth } from '@/auth/auth-context'
import { env } from '@/lib/env'
import { toUserMessage } from '@/lib/errors'
import { useDocumentTitle } from '@/lib/hooks'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/form'
import { Notice } from '@/components/ui/card'
import { CenteredCard } from '@/components/layout/Brand'
import { cn } from '@/lib/cn'

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email wajib diisi').email('Format email tidak valid'),
  password: z.string().min(1, 'Kata sandi wajib diisi'),
})

const signupSchema = z.object({
  fullName: z.string().trim().min(2, 'Nama lengkap wajib diisi'),
  email: z.string().trim().min(1, 'Email wajib diisi').email('Format email tidak valid'),
  password: z
    .string()
    .min(8, 'Kata sandi minimal 8 karakter')
    .regex(/[A-Za-z]/, 'Kata sandi harus memuat huruf')
    .regex(/\d/, 'Kata sandi harus memuat angka'),
})

type LoginValues = z.infer<typeof loginSchema>
type SignupValues = z.infer<typeof signupSchema>

function LoginForm() {
  const { signIn } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) })

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit(async (v) => {
        setError(null)
        try {
          await signIn(v.email.trim(), v.password)
        } catch (e) {
          setError(toUserMessage(e, 'Gagal masuk. Coba lagi.'))
        }
      })}
    >
      {error && <Notice tone="error">{error}</Notice>}
      <Field label="Email" htmlFor="login-email" error={errors.email?.message} required>
        <Input
          id="login-email"
          type="email"
          autoComplete="username"
          inputMode="email"
          invalid={Boolean(errors.email)}
          {...register('email')}
        />
      </Field>
      <Field label="Kata sandi" htmlFor="login-password" error={errors.password?.message} required>
        <Input
          id="login-password"
          type="password"
          autoComplete="current-password"
          invalid={Boolean(errors.password)}
          {...register('password')}
        />
      </Field>
      <Button type="submit" className="w-full" loading={isSubmitting}>
        Masuk
      </Button>
    </form>
  )
}

function SignupForm() {
  const { signUp } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [confirmSent, setConfirmSent] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupValues>({ resolver: zodResolver(signupSchema) })

  if (confirmSent) {
    return (
      <Notice tone="success">
        Akun dibuat. Kami mengirim email konfirmasi — buka tautannya, lalu kembali ke sini dan masuk.
      </Notice>
    )
  }

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit(async (v) => {
        setError(null)
        try {
          const { needsConfirmation } = await signUp(v.email.trim(), v.password, v.fullName.trim())
          if (needsConfirmation) setConfirmSent(true)
        } catch (e) {
          setError(toUserMessage(e, 'Gagal mendaftar. Coba lagi.'))
        }
      })}
    >
      <Notice tone="info">
        Akun pertama yang dibuat akan menjadi <strong>Pemilik (OWNER)</strong> perusahaan. Akun berikutnya
        ditambahkan oleh Pemilik.
      </Notice>
      {error && <Notice tone="error">{error}</Notice>}
      <Field label="Nama lengkap" htmlFor="su-name" error={errors.fullName?.message} required>
        <Input id="su-name" autoComplete="name" invalid={Boolean(errors.fullName)} {...register('fullName')} />
      </Field>
      <Field label="Email" htmlFor="su-email" error={errors.email?.message} required>
        <Input
          id="su-email"
          type="email"
          autoComplete="email"
          inputMode="email"
          invalid={Boolean(errors.email)}
          {...register('email')}
        />
      </Field>
      <Field
        label="Kata sandi"
        htmlFor="su-password"
        error={errors.password?.message}
        hint="Minimal 8 karakter, memuat huruf dan angka."
        required
      >
        <Input
          id="su-password"
          type="password"
          autoComplete="new-password"
          invalid={Boolean(errors.password)}
          {...register('password')}
        />
      </Field>
      <Button type="submit" className="w-full" loading={isSubmitting}>
        Buat akun
      </Button>
    </form>
  )
}

export function LoginPage() {
  useDocumentTitle('Masuk')
  const { user, loading } = useAuth()
  const location = useLocation()
  const [mode, setMode] = useState<'login' | 'signup'>('login')

  const from = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from
  const target = from?.pathname && from.pathname !== '/login' ? `${from.pathname}${from.search ?? ''}` : '/'

  if (!loading && user) return <Navigate to={target} replace />

  return (
    <CenteredCard>
      {env.enableSignup && (
        <div role="tablist" aria-label="Masuk atau daftar" className="mb-6 grid grid-cols-2 rounded-lg bg-slate-100 p-1">
          {(['login', 'signup'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                'rounded-md py-1.5 text-sm font-medium transition-colors',
                mode === m ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900',
              )}
            >
              {m === 'login' ? 'Masuk' : 'Daftar'}
            </button>
          ))}
        </div>
      )}
      {!env.enableSignup && (
        <div className="mb-6">
          <h1 className="text-lg font-semibold text-slate-900">Masuk</h1>
          <p className="mt-1 text-sm text-slate-600">Gunakan akun yang diberikan oleh pemilik perusahaan.</p>
        </div>
      )}
      {env.enableSignup && mode === 'signup' ? <SignupForm /> : <LoginForm />}
    </CenteredCard>
  )
}
