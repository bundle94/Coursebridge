import { useState } from 'react'
import { Flag } from 'lucide-react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Textarea } from '../../components/ui/Field'
import { reportsApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { cn } from '../../lib/cn'
import type { ReportReason, ReportTarget } from '../../lib/types'

const REASONS: { value: ReportReason; label: string; hint: string }[] = [
  { value: 'Spam', label: 'Spam', hint: 'Advertising or repetitive junk' },
  { value: 'Misleading', label: 'Misleading', hint: 'Not what it claims to be' },
  { value: 'OffensiveContent', label: 'Offensive', hint: 'Hateful or abusive' },
  { value: 'Harassment', label: 'Harassment', hint: 'Targeting a person' },
  { value: 'Copyright', label: 'Copyright', hint: "Someone else's work" },
  { value: 'SexualContent', label: 'Sexual content', hint: 'Explicit material' },
  { value: 'Violence', label: 'Violence', hint: 'Graphic or threatening' },
  { value: 'Other', label: 'Something else', hint: 'Tell us below' },
]

/**
 * Flags something for an administrator.
 *
 * Deliberately quiet - a small text link rather than a button competing with the page.
 * Reporting should be easy to find when wanted and easy to ignore otherwise, and a
 * prominent Report control on every card invites idle clicking.
 */
export function ReportButton({
  target,
  targetId,
  label,
  className,
}: {
  target: ReportTarget
  targetId: string
  /** What the user is reporting, echoed back so they can see they picked the right thing. */
  label: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!reason) return

    setBusy(true)
    setError(null)
    try {
      await reportsApi.create({ target, targetId, reason, details: details.trim() || undefined })
      toast.success('Reported. An administrator will take a look.')
      setOpen(false)
      setReason(null)
      setDetails('')
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-faint transition hover:text-amber-700',
          className,
        )}
      >
        <Flag className="h-3.5 w-3.5" />
        Report
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Report this"
        description={label}
      >
        <div className="space-y-4">
          <div>
            <span className="label">What is wrong with it?</span>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
              {REASONS.map((option) => {
                const active = reason === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setReason(option.value)}
                    className={cn(
                      'rounded-xl border px-3.5 py-2.5 text-left transition',
                      active ? 'border-teal-600 bg-teal-50' : 'border-line bg-surface hover:border-teal-300',
                    )}
                  >
                    <span className="block text-[13.5px] font-medium text-ink">{option.label}</span>
                    <span className="mt-0.5 block text-[12px] text-ink-faint">{option.hint}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <Textarea
            label="Anything else?"
            rows={3}
            maxLength={2000}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            hint="Optional, but it helps whoever picks this up."
          />

          {error && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button loading={busy} disabled={!reason} onClick={submit}>
              Send report
            </Button>
          </div>
        </div>
      </Modal>
    </>
  )
}
