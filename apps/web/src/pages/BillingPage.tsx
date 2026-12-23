import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Check } from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'
import { Logo } from '../components/Logo'
import { Skeleton } from '../components/ui/Skeleton'
import { subscriptionsApi } from '../api/endpoints'
import { toApiError } from '../api/client'
import { toast } from '../store/toast'
import { useAuth } from '../store/auth'
import { money } from '../lib/format'
import { cn } from '../lib/cn'
import type { Plan, SubscriptionTier } from '../lib/types'

const tierRank: Record<SubscriptionTier, number> = { Free: 0, Pro: 1, Ultimate: 2 }

export function BillingPage() {
  const navigate = useNavigate()
  const { user, setSession } = useAuth()

  const [plans, setPlans] = useState<Plan[] | null>(null)
  const [matrix, setMatrix] = useState<{ role: string; permission: string; minimumTier: string }[]>([])
  const [busy, setBusy] = useState<SubscriptionTier | null>(null)

  useEffect(() => {
    void subscriptionsApi.plans().then(setPlans).catch(() => setPlans([]))
    void subscriptionsApi.matrix().then(setMatrix).catch(() => setMatrix([]))
  }, [])

  const change = async (tier: SubscriptionTier) => {
    if (!user || tier === user.tier) return
    setBusy(tier)

    try {
      // Payment would be settled by a provider first; the API flips the tier and returns
      // a token carrying the new permission claims.
      const result = await subscriptionsApi.change(tier)
      setSession(result.accessToken, result.user)
      toast.success(
        tier === 'Free' ? 'Moved to the free plan.' : `You are on ${tier}. New features are live now.`,
      )
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setBusy(null)
    }
  }

  // What the user's own role unlocks at each tier, straight from the server matrix.
  const roleMatrix = matrix.filter((m) => m.role === user?.role)

  const prettyPermission = (permission: string) =>
    permission
      .replace(/([A-Z])/g, ' $1')
      .trim()
      .replace(/^./, (c) => c.toUpperCase())

  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5 sm:px-8">
          <Link to="/app">
            <Logo />
          </Link>
          <button
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-ink-muted transition hover:text-teal-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-5 py-12 sm:px-8">
        <div className="mx-auto max-w-2xl text-center">
          {/*<span className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-[13px] font-medium text-teal-800">
            <Sparkles className="h-3.5 w-3.5" />
            You are on {user?.tier}
          </span>*/}
          <h1 className="mt-5 font-display text-[34px] font-semibold leading-tight tracking-tight text-ink sm:text-[40px]">
            Pick the plan that fits how you work
          </h1>
          <p className="mt-4 text-[17px] leading-relaxed text-ink-muted">
            Browsing, enrolling and progress tracking are free forever. The paid plans add the live
            features: chat, classes and video.
          </p>
        </div>

        {plans === null ? (
          <div className="mt-12 grid gap-5 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-96 w-full rounded-3xl" />
            ))}
          </div>
        ) : (
          <div className="mt-12 grid gap-5 lg:grid-cols-3">
            {plans.map((plan) => {
              const current = user?.tier === plan.tier
              const featured = plan.tier === 'Pro'
              const downgrade = user ? tierRank[plan.tier] < tierRank[user.tier] : false

              return (
                <div
                  key={plan.tier}
                  className={cn(
                    'relative flex flex-col rounded-3xl border p-7 transition',
                    featured
                      ? 'border-teal-600 bg-surface shadow-lift lg:-mt-3 lg:mb-3'
                      : 'border-line bg-surface shadow-card',
                    current && !featured && 'ring-2 ring-teal-500/20',
                  )}
                >
                  {featured && (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-teal-600 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
                      Most popular
                    </span>
                  )}

                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-[20px] font-semibold text-ink">{plan.name}</h2>
                    {current && <Badge tone="teal">Current</Badge>}
                  </div>

                  <p className="mt-4 font-display text-[40px] font-semibold leading-none tracking-tight text-ink">
                    {plan.monthlyPrice === 0 ? 'Free' : money(plan.monthlyPrice, plan.currency)}
                    {plan.monthlyPrice > 0 && (
                      <span className="text-[15px] font-medium text-ink-faint">/month</span>
                    )}
                  </p>

                  <ul className="mt-7 flex-1 space-y-3">
                    {plan.highlights.map((highlight) => (
                      <li key={highlight} className="flex items-start gap-2.5">
                        <span
                          className={cn(
                            'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full',
                            plan.tier === 'Ultimate'
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-teal-100 text-teal-700',
                          )}
                        >
                          <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
                        </span>
                        <span className="text-[14.5px] leading-relaxed text-ink-muted">{highlight}</span>
                      </li>
                    ))}
                  </ul>

                  <Button
                    className="mt-7 w-full"
                    size="lg"
                    variant={current ? 'secondary' : plan.tier === 'Ultimate' ? 'accent' : 'primary'}
                    loading={busy === plan.tier}
                    disabled={current}
                    onClick={() => void change(plan.tier)}
                  >
                    {current ? 'Your plan' : downgrade ? `Move to ${plan.name}` : `Upgrade to ${plan.name}`}
                  </Button>
                </div>
              )
            })}
          </div>
        )}

        {/* What your role unlocks */}
        {roleMatrix.length > 0 && (
          <section className="mt-14">
            <h2 className="font-display text-[22px] font-semibold tracking-tight text-ink">
              What each plan unlocks for a {user?.role.toLowerCase()}
            </h2>
            <p className="mt-1.5 text-[15px] text-ink-muted">
              This table is generated from the permission matrix the server enforces.
            </p>

            <div className="mt-6 overflow-hidden rounded-2xl border border-line bg-surface">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-line bg-canvas">
                    <th className="px-5 py-3 text-[12px] font-semibold uppercase tracking-wide text-ink-faint">
                      Capability
                    </th>
                    {(['Free', 'Pro', 'Ultimate'] as SubscriptionTier[]).map((tier) => (
                      <th
                        key={tier}
                        className="px-5 py-3 text-center text-[12px] font-semibold uppercase tracking-wide text-ink-faint"
                      >
                        {tier}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {roleMatrix.map((row) => (
                    <tr key={row.permission} className="border-b border-line last:border-0">
                      <td className="px-5 py-3 text-[14px] text-ink">
                        {prettyPermission(row.permission)}
                      </td>
                      {(['Free', 'Pro', 'Ultimate'] as SubscriptionTier[]).map((tier) => {
                        const included = tierRank[tier] >= tierRank[row.minimumTier as SubscriptionTier]
                        return (
                          <td key={tier} className="px-5 py-3 text-center">
                            {included ? (
                              <Check className="mx-auto h-4 w-4 text-teal-600" strokeWidth={3} />
                            ) : (
                              <span className="text-ink-faint/50">—</span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <p className="mt-10 text-center text-[13px] text-ink-faint">
          This demo switches plans immediately, with no payment step. A production deployment would
          settle through a payment provider and flip the tier from its webhook.
        </p>
      </div>
    </div>
  )
}
