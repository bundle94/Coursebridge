import { useEffect, useState } from 'react'
import { Check, Lock, Pencil, X } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/Skeleton'
import { adminApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { money, relativeTime } from '../../lib/format'
import { cn } from '../../lib/cn'
import type { AdminPlan } from '../../lib/types'

/**
 * Plan pricing. Names and feature lists are product copy and stay in the codebase; the
 * price is configuration and is edited here.
 */
export function PlansTab() {
  const [plans, setPlans] = useState<AdminPlan[] | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = () => {
    void adminApi.plans().then(setPlans).catch(() => setPlans([]))
  }

  useEffect(load, [])

  const startEdit = (plan: AdminPlan) => {
    setEditing(plan.tier)
    setDraft(String(plan.monthlyPrice))
    setError(null)
  }

  const save = async (plan: AdminPlan) => {
    const next = Number(draft)
    if (!Number.isFinite(next) || next <= 0) {
      setError('Enter an amount above zero.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      await adminApi.setPlanPrice(plan.tier, next)
      toast.success(`${plan.name} is now ${money(next, plan.currency)} a month.`)
      setEditing(null)
      load()
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  if (plans === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
      </div>
    )
  }

  const totalMrr = plans.reduce((sum, p) => sum + p.monthlyRevenue, 0)
  const currency = plans[0]?.currency ?? 'EUR'

  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-line bg-canvas px-5 py-4">
        <p className="max-w-xl text-[13.5px] leading-relaxed text-ink-muted">
          Changing a price affects <span className="font-medium text-ink">new subscriptions only</span>.
          Existing subscribers keep the price they signed up at, so the revenue figures below do
          not move when you edit one.
        </p>
        <div className="text-right">
          <p className="text-[12px] font-medium uppercase tracking-wide text-ink-faint">Total MRR</p>
          <p className="font-display text-[22px] font-semibold tracking-tight text-ink">
            {money(totalMrr, currency)}
          </p>
        </div>
      </div>

      <ul className="space-y-3">
        {plans.map((plan) => {
          const isEditing = editing === plan.tier

          return (
            <li key={plan.tier} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-[17px] font-semibold text-ink">{plan.name}</h3>
                    {!plan.editable && (
                      <Badge tone="neutral">
                        <Lock className="h-3 w-3" />
                        Fixed
                      </Badge>
                    )}
                  </div>

                  <p className="mt-1 text-[13px] text-ink-muted">
                    {plan.activeSubscribers.toLocaleString()} active{' '}
                    {plan.activeSubscribers === 1 ? 'subscriber' : 'subscribers'}
                    {plan.monthlyRevenue > 0 && (
                      <> · {money(plan.monthlyRevenue, plan.currency)}/mo earned</>
                    )}
                  </p>

                  <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
                    {plan.highlights.map((h) => (
                      <li key={h} className="flex items-center gap-1.5 text-[12.5px] text-ink-faint">
                        <Check className="h-3 w-3 shrink-0 text-teal-600" />
                        {h}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="shrink-0 text-right">
                  {isEditing ? (
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] text-ink-faint">{plan.currency}</span>
                        <input
                          type="number"
                          min={1}
                          step="0.01"
                          autoFocus
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void save(plan)
                            if (e.key === 'Escape') setEditing(null)
                          }}
                          aria-label={`${plan.name} monthly price`}
                          className="field h-9 w-28 text-right tabular-nums"
                        />
                        <span className="text-[13px] text-ink-faint">/mo</span>
                      </div>

                      {error && (
                        <p className="text-[12.5px] font-medium text-amber-700">{error}</p>
                      )}

                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<X className="h-3.5 w-3.5" />}
                          onClick={() => setEditing(null)}
                          disabled={saving}
                        >
                          Cancel
                        </Button>
                        <Button size="sm" loading={saving} onClick={() => void save(plan)}>
                          Save price
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="font-display text-[26px] font-semibold leading-none tracking-tight text-ink">
                        {plan.monthlyPrice === 0 ? 'Free' : money(plan.monthlyPrice, plan.currency)}
                        {plan.monthlyPrice > 0 && (
                          <span className="text-[13px] font-medium text-ink-faint">/mo</span>
                        )}
                      </p>

                      <p className={cn('mt-1.5 text-[12px]', plan.updatedBy ? 'text-ink-faint' : 'text-transparent')}>
                        {plan.updatedBy
                          ? `Changed by ${plan.updatedBy} ${relativeTime(plan.updatedAt)}`
                          : 'placeholder'}
                      </p>

                      {plan.editable && (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="mt-2"
                          icon={<Pencil className="h-3.5 w-3.5" />}
                          onClick={() => startEdit(plan)}
                        >
                          Edit price
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </>
  )
}
