import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { AtSign, ArrowLeft, Mail } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { InfoTooltip } from '../../components/ui/InfoTooltip'
import { Input } from '../../components/ui/Field'
import { OtpInput } from '../auth/OtpInput'
import { accountApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { useAuth } from '../../store/auth'
import { cn } from '../../lib/cn'
import type { EmailChangeStarted } from '../../lib/types'

/**
 * Two-step email change. The code goes to the *new* address, which proves the user can
 * actually receive mail there - the old address is only told after the fact, so a mistyped
 * new address can never lock anyone out silently.
 */
/** Matches the cooldown the API enforces on sending another code. */
const RESEND_SECONDS = 45

const EASE = [0.22, 1, 0.36, 1] as const

export function ChangeEmail() {
  const { user, refreshProfile } = useAuth()

  const [editing, setEditing] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState<EmailChangeStarted | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Which way the two panels slide. Going to the code reads as forward, stepping back to
  // the address as backward - the same gesture in reverse, so the panel retraces itself
  // rather than arriving from the same side both times.
  const [direction, setDirection] = useState(1)

  // Gates the resend button. The API enforces the same wait, so this explains the pause
  // rather than being the thing that enforces it.
  const [secondsLeft, setSecondsLeft] = useState(0)

  useEffect(() => {
    if (secondsLeft <= 0) return
    const timer = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(timer)
  }, [secondsLeft])

  if (!user) return null

  const reset = () => {
    setEditing(false)
    setPending(null)
    setNewEmail('')
    setPassword('')
    setCode('')
    setError(null)
    setSecondsLeft(0)
  }

  const start = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const started = await accountApi.startEmailChange(newEmail.trim(), password)
      // Re-asking for the same address inside the cooldown sends nothing and returns no
      // code, so keep the development hint already on screen - it is still the live one.
      setPending((current) =>
        started.devOtp || current?.newEmail !== started.newEmail
          ? started
          : { ...started, devOtp: current.devOtp },
      )
      setPassword('')
      setCode('')
      setSecondsLeft(RESEND_SECONDS)
      setDirection(1)
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    if (!pending || secondsLeft > 0 || busy) return

    setBusy(true)
    setError(null)
    try {
      const again = await accountApi.resendEmailChange(pending.requestId)
      // Inside the cooldown nothing is sent and no code comes back; the one on screen stands.
      if (again.devOtp) setPending({ ...again, devOtp: again.devOtp })
      setSecondsLeft(RESEND_SECONDS)
      setCode('')
      toast.success(`Another code is on its way to ${pending.newEmail}.`)
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const confirm = async (entered = code) => {
    if (!pending || entered.length !== 6) return

    setBusy(true)
    setError(null)
    try {
      await accountApi.confirmEmailChange(pending.requestId, entered)
      await refreshProfile()
      reset()
      toast.success('Email address updated. Sign in with it next time.')
    } catch (err) {
      setError(toApiError(err).message)
      setCode('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sunken text-ink-muted">
          <AtSign className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[16px] font-semibold text-ink">Email address</h2>
          <p className="mt-1.5 break-words text-[13.5px] text-ink-muted">
            You sign in with <span className="font-medium text-ink">{user.email}</span>.
          </p>
        </div>

        {!editing && (
          <div className="flex shrink-0 items-center gap-2">
            <InfoTooltip title="How changing your email works">
              Enter the new address and your current password. We email a six-digit code to
              the new address — enter it here and the change takes effect. Until you do,
              you keep signing in with your old address, and nothing changes if you walk away.
            </InfoTooltip>

            <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
              Change
            </Button>
          </div>
        )}
      </div>

      {(editing || pending) && (
        /* One panel at a time, keyed on the step: moving to the code and stepping back
           to the address are the same slide in opposite directions, and the container
           eases its own height so the card does not jump between two different shapes.
           The -mx-1/px-1 pair buys the clipped box enough room for focus rings. */
        <div className="mt-5 border-t border-line pt-5">
          <motion.div
            layout
            transition={{ duration: 0.26, ease: EASE }}
            className="-mx-1 overflow-hidden px-1"
          >
            <motion.div
              key={pending ? 'code' : 'address'}
              initial={{ opacity: 0, x: direction * 18 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.22, ease: EASE }}
            >
              {pending ? (
                <div>
                  <p className="text-[13.5px] leading-relaxed text-ink-muted">
                    Enter the code we sent to{' '}
                    <span className="font-medium text-ink">{pending.newEmail}</span>. Nothing changes
                    until you do.
                  </p>

                  <div className="mt-4">
                    <OtpInput
                      value={code}
                      onChange={setCode}
                      onComplete={confirm}
                      disabled={busy}
                      invalid={!!error}
                    />
                  </div>

                  {pending.devOtp && (
                    <div className="mt-4 rounded-xl border border-dashed border-teal-300 bg-teal-50/60 px-3.5 py-2.5">
                      <p className="text-[13px] text-teal-800">
                        <span className="font-semibold">Development mode:</span> your code is{' '}
                        <span className="font-mono font-semibold tracking-wider">{pending.devOtp}</span>
                      </p>
                    </div>
                  )}

                  {error && (
                    <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900">
                      {error}
                    </p>
                  )}

                  <div className="mt-4 flex items-center justify-between text-[13px]">
                    <button
                      type="button"
                      onClick={() => {
                        setDirection(-1)
                        setPending(null)
                        setError(null)
                        setSecondsLeft(0)
                      }}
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

                  <div className="mt-4 flex justify-end">
                    <Button loading={busy} disabled={code.length !== 6} onClick={() => confirm()}>
                      Confirm
                    </Button>
                  </div>
                </div>
              ) : (
                <form onSubmit={start} className="space-y-4">
                  <Input
                    label="New email address"
                    type="email"
                    autoComplete="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    hint="We will send a six digit code there to check it reaches you."
                  />
                  <Input
                    label="Your password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    hint="Confirms it is you, not someone using your open session."
                  />

                  {error && (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900">
                      {error}
                    </p>
                  )}

                  <div className="flex justify-end gap-3">
                    <Button type="button" variant="ghost" onClick={reset}>
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      loading={busy}
                      disabled={!newEmail.includes('@') || password.length === 0}
                      icon={<Mail className="h-3.5 w-3.5" />}
                    >
                      Send code
                    </Button>
                  </div>
                </form>
              )}
            </motion.div>
          </motion.div>
        </div>
      )}
    </section>
  )
}
