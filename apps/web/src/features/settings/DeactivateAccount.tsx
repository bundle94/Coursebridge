import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, ShieldX } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { authApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { useAuth } from '../../store/auth'
import type { DeactivationImpact } from '../../lib/types'

/**
 * Account deactivation. Deliberately a few steps: open a dialog, read what it affects,
 * re-enter the password. Nothing is deleted - an administrator can re-enable the account.
 */
export function DeactivateAccount() {
  const navigate = useNavigate()
  const { user, signOut } = useAuth()

  const [open, setOpen] = useState(false)
  const [impact, setImpact] = useState<DeactivationImpact | null>(null)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setPassword('')
    setError(null)
    void authApi.deactivationImpact().then(setImpact).catch(() => setImpact(null))
  }, [open])

  const confirm = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)

    try {
      await authApi.deactivate(password)
      // The server has already revoked every session; clear local state and leave.
      await signOut().catch(() => undefined)
      toast.success('Your account has been deactivated.')
      navigate('/', { replace: true })
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  if (!user) return null

  return (
    <>
      <section className="rounded-2xl border border-amber-200 bg-amber-50/40 p-6">
        <div className="flex flex-wrap items-start gap-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <ShieldX className="h-5 w-5" />
          </span>

          <div className="min-w-0 flex-1">
            <h2 className="font-display text-[16px] font-semibold text-ink">Deactivate account</h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-muted">
              Signs you out everywhere and blocks sign-in. Your courses, enrolments and progress
              are kept — an administrator can re-enable the account if you change your mind.
            </p>
          </div>

          <Button variant="danger" onClick={() => setOpen(true)}>
            Deactivate account
          </Button>
        </div>
      </section>

      <Modal
        open={open}
        onClose={() => !busy && setOpen(false)}
        size="lg"
        title="Deactivate your account?"
        description="Confirm with your password to continue."
      >
        <form onSubmit={confirm} className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="text-[13.5px] leading-relaxed text-amber-900">
              <p className="font-semibold">You will be signed out of every device immediately.</p>
              <p className="mt-1">
                You will not be able to sign back in. Nothing is deleted, and an administrator can
                restore access.
              </p>
            </div>
          </div>

          {impact && (impact.publishedCourses > 0 || impact.activeEnrollments > 0) && (
            <div className="rounded-xl border border-line bg-canvas px-4 py-3">
              <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-faint">
                What this affects
              </p>
              <ul className="mt-2 space-y-1 text-[13.5px] text-ink-muted">
                {impact.publishedCourses > 0 && (
                  <li>
                    <span className="font-semibold text-ink">{impact.publishedCourses}</span>{' '}
                    published {impact.publishedCourses === 1 ? 'course' : 'courses'} stay in the
                    catalogue, with{' '}
                    <span className="font-semibold text-ink">{impact.enrolledStudents}</span>{' '}
                    enrolled {impact.enrolledStudents === 1 ? 'student' : 'students'} who will no
                    longer be able to reach you.
                  </li>
                )}
                {impact.activeEnrollments > 0 && (
                  <li>
                    <span className="font-semibold text-ink">{impact.activeEnrollments}</span>{' '}
                    unfinished {impact.activeEnrollments === 1 ? 'course' : 'courses'} you are
                    partway through.
                  </li>
                )}
              </ul>
            </div>
          )}

          {impact?.isLastAdmin && (
            <div className="rounded-xl border border-amber-300 bg-amber-100 px-4 py-3 text-[13.5px] text-amber-900">
              You are the only active administrator. Promote another admin before deactivating.
            </div>
          )}

          <Input
            label="Your password"
            type="password"
            autoComplete="current-password"
            required
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={error}
          />

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
              Keep my account
            </Button>
            <Button
              type="submit"
              variant="accent"
              loading={busy}
              disabled={!password || impact?.isLastAdmin}
            >
              Deactivate
            </Button>
          </div>
        </form>
      </Modal>
    </>
  )
}
