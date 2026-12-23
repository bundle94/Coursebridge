import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import { AuthLayout } from './AuthLayout'
import { Button } from '../../components/ui/Button'
import { Checkbox, Input } from '../../components/ui/Field'
import { useAuth } from '../../store/auth'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'

/** Last email used is remembered locally so the field is prefilled next visit. */
const LAST_EMAIL_KEY = 'cb:last-email'
const REMEMBER_KEY = 'cb:remember'

export function SignInPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { signIn, user } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const redirectTo = (location.state as { from?: string } | null)?.from ?? '/app'

  useEffect(() => {
    // Only restore the address when the box was ticked last time.
    const remembered = localStorage.getItem(REMEMBER_KEY) === '1'
    setRememberMe(remembered)
    if (remembered) setEmail(localStorage.getItem(LAST_EMAIL_KEY) ?? '')
  }, [])

  useEffect(() => {
    if (user) navigate(redirectTo, { replace: true })
  }, [user, navigate, redirectTo])

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    setSubmitting(true)

    try {
      await signIn(email.trim(), password, rememberMe)

      if (rememberMe) {
        localStorage.setItem(REMEMBER_KEY, '1')
        localStorage.setItem(LAST_EMAIL_KEY, email.trim())
      } else {
        localStorage.removeItem(REMEMBER_KEY)
        localStorage.removeItem(LAST_EMAIL_KEY)
      }

      toast.success('Welcome back.')
      navigate(redirectTo, { replace: true })
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      panelTitle="Pick up exactly where you stopped."
      panelBody="CourseBridge remembers your place in every lesson, keeps your conversations with creators in one thread, and puts live classes a click away."
      panelFooter={
        <div className="rounded-2xl border border-teal-500/40 bg-teal-800/40 p-5 backdrop-blur-sm">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-300">
            Demo accounts
          </p>
          <ul className="mt-2.5 space-y-1 text-sm text-teal-50/85">
            <li><span className="font-medium text-white">student.pro@coursebridge.app</span> — Pro student</li>
            <li><span className="font-medium text-white">creator@coursebridge.app</span> — Pro creator</li>
            <li><span className="font-medium text-white">admin@coursebridge.app</span> — Admin</li>
          </ul>
          <p className="mt-2.5 text-xs text-teal-200/70">Password for all: Password123!</p>
        </div>
      }
    >
      <div className="mb-8">
        <h1 className="font-display text-[28px] font-semibold tracking-tight text-ink">Sign in</h1>
        <p className="mt-1.5 text-[15px] text-ink-muted">
          New here?{' '}
          <Link to="/signup" className="font-medium text-teal-700 underline-offset-4 hover:underline">
            Create an account
          </Link>
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Input
          label="Email"
          type="email"
          name="email"
          autoComplete="username"
          required
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <div className="relative">
          <Input
            label="Password"
            type={showPassword ? 'text' : 'password'}
            name="password"
            autoComplete="current-password"
            required
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="pr-11"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute right-3 top-[34px] rounded-md p-1 text-ink-faint transition hover:text-ink"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-800"
          >
            {error}
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <Checkbox
            label="Remember me"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
          />
          <Link
            to="/forgot-password"
            className="text-sm font-medium text-ink-muted underline-offset-4 hover:text-teal-700 hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        <Button type="submit" size="lg" loading={submitting} className="w-full">
          Sign in
          {!submitting && <ArrowRight className="h-4 w-4" />}
        </Button>

        <p className="pt-1 text-center text-[13px] leading-relaxed text-ink-faint">
          Ticking <span className="font-medium text-ink-muted">Remember me</span> keeps you signed in on
          this device for 30 days. Leave it off and the session ends when you close the browser.
        </p>
      </form>
    </AuthLayout>
  )
}
