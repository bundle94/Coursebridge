import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Mail, X } from 'lucide-react'
import { AuthLayout } from './AuthLayout'
import { OtpInput } from './OtpInput'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { authApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { cn } from '../../lib/cn'

type Step = 'email' | 'code' | 'password'

/** Matches the cooldown the API enforces on sending another code. */
const RESEND_SECONDS = 45

const STEPS: { key: Step; label: string }[] = [
  { key: 'email', label: 'Your email' },
  { key: 'code', label: 'Confirm the code' },
  { key: 'password', label: 'New password' },
]

/** The same rules the API enforces, shown while typing rather than only on submit. */
const RULES = [
  { label: 'At least 8 characters', test: (v: string) => v.length >= 8 },
  { label: 'One uppercase letter', test: (v: string) => /[A-Z]/.test(v) },
  { label: 'One number', test: (v: string) => /\d/.test(v) },
] as const

export function ForgotPasswordPage() {
  const navigate = useNavigate()

  const [step, setStep] = useState<Step>('email')
  const [direction, setDirection] = useState(1)

  const [email, setEmail] = useState('')
  const [requestId, setRequestId] = useState<string | null>(null)
  const [devOtp, setDevOtp] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [resetToken, setResetToken] = useState<string | null>(null)

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Gates the resend button. The API enforces the same wait, so this is a courtesy that
  // explains why nothing happens rather than the thing stopping it.
  const [secondsLeft, setSecondsLeft] = useState(0)

  useEffect(() => {
    if (secondsLeft <= 0) return
    const timer = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(timer)
  }, [secondsLeft])

  const stepIndex = STEPS.findIndex((s) => s.key === step)

  const goTo = (next: Step) => {
    setDirection(STEPS.findIndex((s) => s.key === next) > stepIndex ? 1 : -1)
    setError(null)
    setStep(next)
  }

  const checks = useMemo(() => RULES.map((r) => ({ ...r, ok: r.test(password) })), [password])
  const strong = checks.every((c) => c.ok)
  const mismatch = confirm.length > 0 && confirm !== password

  const submitEmail = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const started = await authApi.startPasswordReset(email.trim())
      setRequestId(started.requestId)
      setDevOtp(started.devOtp ?? null)
      setSecondsLeft(RESEND_SECONDS)
      setCode('')
      goTo('code')
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    if (secondsLeft > 0 || busy) return

    setBusy(true)
    setError(null)
    try {
      // Starting again is the resend: it supersedes the request already in flight.
      const started = await authApi.startPasswordReset(email.trim())
      setRequestId(started.requestId)
      // Only overwrite the development hint when a new code was actually issued - inside the
      // cooldown the server sends nothing, and the code already on screen is still the one.
      if (started.devOtp) setDevOtp(started.devOtp)
      setSecondsLeft(RESEND_SECONDS)
      setCode('')
      toast.success('If that address has an account, another code is on its way.')
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const submitCode = async (entered = code) => {
    if (!requestId || entered.length !== 6) return

    setBusy(true)
    setError(null)
    try {
      const { resetToken: token } = await authApi.verifyPasswordReset(requestId, entered)
      setResetToken(token)
      goTo('password')
    } catch (err) {
      setError(toApiError(err).message)
      setCode('')
    } finally {
      setBusy(false)
    }
  }

  const submitPassword = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!requestId || !resetToken || !strong || mismatch) return

    setBusy(true)
    setError(null)
    try {
      await authApi.completePasswordReset(requestId, resetToken, password)
      toast.success('Password reset. Sign in with your new one.')
      navigate('/signin', { replace: true })
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const slide = {
    initial: { opacity: 0, x: direction * 28 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: direction * -28 },
    transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const },
  }

  return (
    <AuthLayout
      panelTitle="Locked out? It happens."
      panelBody="We will email a six digit code to the address on your account. Enter it, choose a new password, and every other device is signed out for you."
      panelFooter={
        <ol className="space-y-3">
          {STEPS.map((s, index) => (
            <li key={s.key} className="flex items-center gap-3">
              <span
                className={cn(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                  index < stepIndex
                    ? 'border-amber-300 bg-amber-300 text-teal-900'
                    : index === stepIndex
                      ? 'border-white bg-white text-teal-800'
                      : 'border-teal-400/50 text-teal-200/80',
                )}
              >
                {index < stepIndex ? <Check className="h-3.5 w-3.5" /> : index + 1}
              </span>
              <span className={cn('text-sm', index <= stepIndex ? 'text-white' : 'text-teal-100/60')}>
                {s.label}
              </span>
            </li>
          ))}
        </ol>
      }
    >
      {/* Progress rail */}
      <div className="mb-7">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[13px] font-medium text-ink-muted">
            Step {stepIndex + 1} of {STEPS.length}
          </p>
          <Link to="/signin" className="text-[13px] font-medium text-teal-700 underline-offset-4 hover:underline">
            Back to sign in
          </Link>
        </div>
        <div className="flex gap-1.5">
          {STEPS.map((s, index) => (
            <div
              key={s.key}
              className={cn(
                'h-1 flex-1 rounded-full transition-colors duration-300',
                index <= stepIndex ? 'bg-teal-600' : 'bg-line',
              )}
            />
          ))}
        </div>
      </div>

      <AnimatePresence mode="wait" custom={direction}>
        {/* ---------------- Step 1: email ---------------- */}
        {step === 'email' && (
          <motion.form key="email" {...slide} onSubmit={submitEmail} noValidate>
            <h1 className="font-display text-[26px] font-semibold tracking-tight text-ink">
              Reset your password
            </h1>
            <p className="mt-1.5 text-[15px] leading-relaxed text-ink-muted">
              Enter the address you sign in with and we will send you a code.
            </p>

            <div className="mt-6">
              <Input
                label="Email"
                type="email"
                autoComplete="username"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            {error && <ErrorNote message={error} />}

            <Button
              type="submit"
              size="lg"
              className="mt-6 w-full"
              loading={busy}
              disabled={!email.includes('@')}
            >
              Send code
              {!busy && <Mail className="h-4 w-4" />}
            </Button>
          </motion.form>
        )}

        {/* ---------------- Step 2: code ---------------- */}
        {step === 'code' && (
          <motion.div key="code" {...slide}>
            <h1 className="font-display text-[26px] font-semibold tracking-tight text-ink">
              Check your inbox
            </h1>
            <p className="mt-1.5 text-[15px] leading-relaxed text-ink-muted">
              If <span className="font-medium text-ink">{email.trim()}</span> has an account, a six
              digit code is on its way.
            </p>

            <div className="mt-6">
              <OtpInput
                value={code}
                onChange={setCode}
                onComplete={submitCode}
                disabled={busy}
                invalid={!!error}
              />
            </div>

            {devOtp && (
              <div className="mt-4 rounded-xl border border-dashed border-teal-300 bg-teal-50/60 px-3.5 py-2.5">
                <p className="text-[13px] text-teal-800">
                  <span className="font-semibold">Development mode:</span> your code is{' '}
                  <span className="font-mono font-semibold tracking-wider">{devOtp}</span>
                </p>
              </div>
            )}

            {error && <ErrorNote message={error} />}

            <Button
              size="lg"
              className="mt-6 w-full"
              loading={busy}
              disabled={code.length !== 6}
              onClick={() => submitCode()}
            >
              Continue
              {!busy && <ArrowRight className="h-4 w-4" />}
            </Button>

            <div className="mt-4 flex items-center justify-between text-[13px]">
              <button
                type="button"
                onClick={() => goTo('email')}
                className="inline-flex items-center gap-1.5 font-medium text-ink-muted underline-offset-4 hover:text-ink hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Use a different address
              </button>
              <button
                type="button"
                onClick={resend}
                disabled={secondsLeft > 0 || busy}
                className={cn(
                  'font-medium underline-offset-4',
                  secondsLeft > 0 ? 'cursor-not-allowed text-ink-faint' : 'text-teal-700 hover:underline',
                )}
              >
                {secondsLeft > 0 ? `Resend in ${secondsLeft}s` : 'Resend code'}
              </button>
            </div>
          </motion.div>
        )}

        {/* ---------------- Step 3: new password ---------------- */}
        {step === 'password' && (
          <motion.form key="password" {...slide} onSubmit={submitPassword} noValidate>
            <h1 className="font-display text-[26px] font-semibold tracking-tight text-ink">
              Choose a new password
            </h1>
            <p className="mt-1.5 text-[15px] leading-relaxed text-ink-muted">
              Everywhere you are currently signed in will be signed out.
            </p>

            <div className="mt-6 space-y-4">
              <div className="relative">
                <Input
                  label="New password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-[34px] rounded-md p-1 text-ink-faint hover:text-ink"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              <Input
                label="Confirm new password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                error={mismatch ? 'These do not match.' : null}
              />

              {password.length > 0 && (
                <ul className="flex flex-wrap gap-x-5 gap-y-1.5">
                  {checks.map((check) => (
                    <li
                      key={check.label}
                      className={cn(
                        'flex items-center gap-1.5 text-[12.5px]',
                        check.ok ? 'text-teal-700' : 'text-ink-faint',
                      )}
                    >
                      {check.ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                      {check.label}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {error && <ErrorNote message={error} />}

            <Button
              type="submit"
              size="lg"
              className="mt-6 w-full"
              loading={busy}
              disabled={!strong || mismatch || confirm.length === 0}
            >
              Set new password
              {!busy && <ArrowRight className="h-4 w-4" />}
            </Button>
          </motion.form>
        )}
      </AnimatePresence>
    </AuthLayout>
  )
}

function ErrorNote({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-800"
    >
      {message}
    </div>
  )
}
