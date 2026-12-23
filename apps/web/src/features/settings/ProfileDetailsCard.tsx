import { useEffect, useState } from 'react'
import { UserRoundSearch } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { ProfileDetailsModal } from '../profile/ProfileDetailsModal'
import { accountApi } from '../../api/endpoints'
import type { ProfileDetailsForm } from '../../lib/types'

/**
 * The way back into the extra-details form once it has been answered.
 *
 * Collecting this and then offering no way to review or change it would be the wrong
 * shape: the answers belong to the person who gave them.
 */
export function ProfileDetailsCard() {
  const [form, setForm] = useState<ProfileDetailsForm | null>(null)
  const [open, setOpen] = useState(false)

  const load = () => {
    void accountApi.profileDetails().then(setForm).catch(() => setForm(null))
  }

  useEffect(load, [])

  const answered = !!form?.details.completedAt
  const country = form?.countries.find((c) => c.code === form.details.countryCode)
  const topics = form?.details.categoryIds.length ?? 0

  return (
    <>
      <section className="card p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sunken text-ink-muted">
            <UserRoundSearch className="h-5 w-5" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-[16px] font-semibold text-ink">About you</h2>
              <Badge tone={answered ? 'teal' : 'neutral'}>
                {answered ? 'Answered' : 'Not answered'}
              </Badge>
            </div>

            <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-muted">
              Where you are, what you want to learn, and what you are here for. Used to
              recommend courses and to tell creators what people are asking for. Only country,
              topics and goal are required — the rest is optional and you can change or clear
              any of it here.
            </p>

            {answered && (
              <p className="mt-2.5 text-[13px] text-ink-faint">
                {country?.name ?? 'No country'} · {topics} {topics === 1 ? 'topic' : 'topics'}
              </p>
            )}
          </div>

          <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
            {answered ? 'Edit' : 'Fill in'}
          </Button>
        </div>
      </section>

      <ProfileDetailsModal open={open} onClose={() => setOpen(false)} onSaved={load} />
    </>
  )
}
