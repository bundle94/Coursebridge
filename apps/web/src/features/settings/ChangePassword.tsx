import { useMemo, useState } from 'react'
import { Check, KeyRound, X } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { Switch } from '../../components/ui/Switch'
import { accountApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { cn } from '../../lib/cn'

/** The same rules the API enforces, shown while typing rather than only on submit. */
const RULES = [
  { label: 'At least 8 characters', test: (v: string) => v.length >= 8 },
  { label: 'One uppercase letter', test: (v: string) => /[A-Z]/.test(v) },
  { label: 'One number', test: (v: string) => /\d/.test(v) },
] as const

export function ChangePassword() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [signOutOthers, setSignOutOthers] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const checks = useMemo(() => RULES.map((r) => ({ ...r, ok: r.test(next) })), [next])
  const strong = checks.every((c) => c.ok)
  const mismatch = confirm.length > 0 && confirm !== next
  const canSubmit = current.length > 0 && strong && !mismatch && confirm.length > 0

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canSubmit) return

    setBusy(true)
    setError(null)
    try {
      await accountApi.changePassword({
        currentPassword: current,
        newPassword: next,
        signOutOtherSessions: signOutOthers,
      })

      setCurrent('')
      setNext('')
      setConfirm('')
      toast.success(
        signOutOthers
          ? 'Password changed. Other devices have been signed out.'
          : 'Password changed.',
      )
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="card p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sunken text-ink-muted">
          <KeyRound className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[16px] font-semibold text-ink">Password</h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-muted">
            You will need your current password. We will email you whenever it changes, so you
            find out quickly if it was not you.
          </p>
        </div>
      </div>

      <div className="mt-5 space-y-4">
        <Input
          label="Current password"
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="New password"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
          <Input
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={mismatch ? 'These do not match.' : null}
          />
        </div>

        {next.length > 0 && (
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

        <Switch
          checked={signOutOthers}
          onChange={setSignOutOthers}
          label="Sign out my other devices"
          description="Recommended. This device stays signed in."
        />

        {error && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900">
            {error}
          </p>
        )}

        <div className="flex justify-end">
          <Button type="submit" loading={busy} disabled={!canSubmit}>
            Change password
          </Button>
        </div>
      </div>
    </form>
  )
}
