import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft, ArrowRight, BadgeCheck, Check, Eye, EyeOff, GraduationCap, Mail, Users,
} from 'lucide-react'
import { AuthLayout } from './AuthLayout'
import { OtpInput } from './OtpInput'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { authApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { useAuth } from '../../store/auth'
import { toast } from '../../store/toast'
import { cn } from '../../lib/cn'
import type { UserRole } from '../../lib/types'

type Step = 'role' | 'email' | 'otp' | 'profile'

const steps: { key: Step; label: string }[] = [
  { key: 'role', label: 'Account type' },
  { key: 'email', label: 'Email' },
  { key: 'otp', label: 'Verify' },
  { key: 'profile', label: 'Your details' },
]

export function SignUpPage() {
  const navigate = useNavigate()
  const { setSession } = useAuth()

  const [step, setStep] = useState<Step>('role')
  const [direction, setDirection] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Collected across the wizard
  const [role, setRole] = useState<UserRole | null>(null)
  const [email, setEmail] = useState('')
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [devOtp, setDevOtp] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const stepIndex = steps.findIndex((s) => s.key === step)

  const goTo = (next: Step) => {
    setDirection(steps.findIndex((s) => s.key === next) > stepIndex ? 1 : -1)
    setError(null)
    setStep(next)
  }

  // Countdown on the OTP step, which gates the resend button.
  useEffect(() => {
    if (secondsLeft <= 0) return
    const timer = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(timer)
  }, [secondsLeft])

  const passwordChecks = useMemo(
    () => [
      { label: 'At least 8 characters', ok: password.length >= 8 },
      { label: 'One uppercase letter', ok: /[A-Z]/.test(password) },
      { label: 'One number', ok: /\d/.test(password) },
    ],
    [password],
  )
  const passwordValid = passwordChecks.every((c) => c.ok)

  // ---- step actions ----

  const submitEmail = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!role) return
    setBusy(true)
    setError(null)

    try {
      const result = await authApi.startRegistration(role, email.trim())
      setSessionId(result.sessionId)
      setDevOtp(result.devOtp ?? null)
      setSecondsLeft(45)
      setCode('')
      goTo('otp')
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const submitOtp = async (candidate?: string) => {
    const value = candidate ?? code
    if (!sessionId || value.length !== 6) return
    setBusy(true)
    setError(null)

    try {
      await authApi.verifyOtp(sessionId, value)
      goTo('profile')
    } catch (err) {
      setError(toApiError(err).message)
      setCode('')
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    if (!sessionId || secondsLeft > 0) return
    setBusy(true)
    setError(null)

    try {
      const result = await authApi.resendOtp(sessionId)
      // Only replace the development hint when a new code was actually issued: inside the
      // server's cooldown nothing is sent, and the code already on screen is still the live one.
      if (result.devOtp) setDevOtp(result.devOtp)
      setSecondsLeft(45)
      setCode('')
      toast.success(`A new code is on its way to ${email}.`)
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const submitProfile = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!sessionId || !passwordValid) return
    setBusy(true)
    setError(null)

    try {
      const result = await authApi.completeRegistration({
        sessionId,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phoneNumber: phoneNumber.trim(),
        password,
      })
      setSession(result.accessToken, result.user)
      toast.success(`Welcome to CourseBridge, ${result.user.firstName}.`)
      navigate('/app', { replace: true })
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
      panelTitle={
        role === 'Creator'
          ? 'Teach what you know. Keep what you earn.'
          : 'Four short steps, then you are learning.'
      }
      panelBody={
        role === 'Creator'
          ? 'Publish courses with video, notes and PDFs, hold live classes, and talk to the students who enrol.'
          : 'Tell us who you are, confirm your email, and your free account is ready. Upgrade later only if you want chat, live classes or video.'
      }
      panelFooter={
        <ol className="space-y-3">
          {steps.map((s, index) => (
            <li key={s.key} className="flex items-center gap-3">
              <span
                className={cn(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                  index < stepIndex && 'border-amber-400 bg-amber-400 text-teal-900',
                  index === stepIndex && 'border-white bg-white text-teal-800',
                  index > stepIndex && 'border-teal-500/50 text-teal-200/70',
                )}
              >
                {index < stepIndex ? <Check className="h-3.5 w-3.5" /> : index + 1}
              </span>
              <span
                className={cn(
                  'text-[15px]',
                  index <= stepIndex ? 'font-medium text-white' : 'text-teal-200/60',
                )}
              >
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
            Step {stepIndex + 1} of {steps.length}
          </p>
          <Link to="/signin" className="text-[13px] font-medium text-teal-700 underline-offset-4 hover:underline">
            I have an account
          </Link>
        </div>
        <div className="flex gap-1.5">
          {steps.map((s, index) => (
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
        {/* ---------------- Step 1: role ---------------- */}
        {step === 'role' && (
          <motion.div key="role" {...slide}>
            <h1 className="font-display text-[26px] font-semibold tracking-tight text-ink">
              How will you use CourseBridge?
            </h1>
            <p className="mt-1.5 text-[15px] text-ink-muted">
              This sets up your workspace. You can talk to us later if it changes.
            </p>

            <div className="mt-6 space-y-3">
              {([
                {
                  value: 'Student' as const,
                  icon: <GraduationCap className="h-5 w-5" />,
                  title: 'I am here to learn',
                  body: 'Enrol in courses, track your progress, and reach your creators directly.',
                },
                {
                  value: 'Creator' as const,
                  icon: <Users className="h-5 w-5" />,
                  title: 'I am here to teach',
                  body: 'Build courses with video and PDFs, host live classes, and grow an audience.',
                },
              ]).map((option) => {
                const selected = role === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setRole(option.value)}
                    aria-pressed={selected}
                    className={cn(
                      'group flex w-full items-start gap-4 rounded-2xl border p-4 text-left transition-all',
                      selected
                        ? 'border-teal-600 bg-teal-50/80 ring-4 ring-teal-500/10'
                        : 'border-line bg-surface hover:border-teal-300 hover:bg-teal-50/30',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition',
                        selected ? 'bg-teal-600 text-white' : 'bg-sunken text-ink-muted group-hover:text-teal-700',
                      )}
                    >
                      {option.icon}
                    </span>
                    <span className="flex-1">
                      <span className="block font-display text-[15px] font-semibold text-ink">
                        {option.title}
                      </span>
                      <span className="mt-0.5 block text-sm leading-relaxed text-ink-muted">
                        {option.body}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition',
                        selected ? 'border-teal-600 bg-teal-600 text-white' : 'border-line',
                      )}
                    >
                      {selected && <Check className="h-3 w-3" />}
                    </span>
                  </button>
                )
              })}
            </div>

            <Button
              size="lg"
              className="mt-6 w-full"
              disabled={!role}
              onClick={() => goTo('email')}
            >
              Continue
              <ArrowRight className="h-4 w-4" />
            </Button>
          </motion.div>
        )}

        {/* ---------------- Step 2: email ---------------- */}
        {step === 'email' && (
          <motion.form key="email" {...slide} onSubmit={submitEmail} noValidate>
            <h1 className="font-display text-[26px] font-semibold tracking-tight text-ink">
              What is your email?
            </h1>
            <p className="mt-1.5 text-[15px] text-ink-muted">
              We will send a six digit code to confirm it is yours.
            </p>

            <div className="mt-6">
              <Input
                label="Email address"
                type="email"
                autoComplete="email"
                required
                autoFocus
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            {error && <ErrorNote message={error} />}

            <div className="mt-6 flex gap-3">
              <Button type="button" variant="secondary" size="lg" onClick={() => goTo('role')}>
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
              <Button type="submit" size="lg" loading={busy} className="flex-1" disabled={!email.includes('@')}>
                Send code
                {!busy && <Mail className="h-4 w-4" />}
              </Button>
            </div>
          </motion.form>
        )}

        {/* ---------------- Step 3: OTP ---------------- */}
        {step === 'otp' && (
          <motion.div key="otp" {...slide}>
            <h1 className="font-display text-[26px] font-semibold tracking-tight text-ink">
              Check your inbox
            </h1>
            <p className="mt-1.5 text-[15px] leading-relaxed text-ink-muted">
              We sent a six digit code to <span className="font-medium text-ink">{email}</span>.
            </p>

            <div className="mt-6">
              <OtpInput
                value={code}
                onChange={setCode}
                onComplete={submitOtp}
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
              onClick={() => submitOtp()}
            >
              Verify email
              {!busy && <BadgeCheck className="h-4 w-4" />}
            </Button>

            <div className="mt-4 flex items-center justify-between text-[13px]">
              <button
                type="button"
                onClick={() => goTo('email')}
                className="font-medium text-ink-muted underline-offset-4 hover:text-ink hover:underline"
              >
                Use a different email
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

        {/* ---------------- Step 4: profile ---------------- */}
        {step === 'profile' && (
          <motion.form key="profile" {...slide} onSubmit={submitProfile} noValidate>
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3 py-1">
              <BadgeCheck className="h-3.5 w-3.5 text-teal-600" />
              <span className="text-[13px] font-medium text-teal-800">Email verified</span>
            </div>

            <h1 className="font-display text-[26px] font-semibold tracking-tight text-ink">
              Nearly there
            </h1>
            <p className="mt-1.5 text-[15px] text-ink-muted">
              A few details and your {role === 'Creator' ? 'creator' : 'student'} account is live.
            </p>

            <div className="mt-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="First name"
                  autoComplete="given-name"
                  required
                  autoFocus
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                />
                <Input
                  label="Last name"
                  autoComplete="family-name"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </div>

              <Input
                label="Phone number"
                type="tel"
                autoComplete="tel"
                required
                placeholder="+353 86 123 4567"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
              />

              <div className="relative">
                <Input
                  label="Password"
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
                  className="absolute right-3 top-[34px] rounded-md p-1 text-ink-faint transition hover:text-ink"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              <ul className="grid gap-1.5 sm:grid-cols-3">
                {passwordChecks.map((check) => (
                  <li
                    key={check.label}
                    className={cn(
                      'flex items-center gap-1.5 text-[12px] transition-colors',
                      check.ok ? 'text-teal-700' : 'text-ink-faint',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border',
                        check.ok ? 'border-teal-600 bg-teal-600 text-white' : 'border-line',
                      )}
                    >
                      {check.ok && <Check className="h-2 w-2" strokeWidth={4} />}
                    </span>
                    {check.label}
                  </li>
                ))}
              </ul>
            </div>

            {error && <ErrorNote message={error} />}

            <Button
              type="submit"
              size="lg"
              className="mt-6 w-full"
              loading={busy}
              disabled={!firstName || !lastName || !phoneNumber || !passwordValid}
            >
              Create account
              {!busy && <ArrowRight className="h-4 w-4" />}
            </Button>

            <p className="mt-3 text-center text-[13px] text-ink-faint">
              You start on the free plan. Nothing to pay.
            </p>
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
