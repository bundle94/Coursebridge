import { Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { SubscriptionTier } from '../lib/types'
import { cn } from '../lib/cn'

/**
 * The one place a tier gate is explained to the user. Every permission-blocked
 * surface routes through this so the message and the upsell stay consistent.
 */
export function UpgradePrompt({
  tier,
  feature,
  description,
  className,
  compact,
}: {
  tier: Exclude<SubscriptionTier, 'Free'>
  feature: string
  description?: string
  className?: string
  compact?: boolean
}) {
  const tone = tier === 'Ultimate' ? 'amber' : 'teal'

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border px-6 text-center',
        compact ? 'py-6' : 'py-12',
        tone === 'amber' ? 'border-amber-200 bg-amber-50/70' : 'border-teal-200 bg-teal-50/70',
        className,
      )}
    >
      <div
        className={cn(
          'mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-2xl',
          tone === 'amber' ? 'bg-amber-500 text-white' : 'bg-teal-600 text-white',
        )}
      >
        <Sparkles className="h-5 w-5" />
      </div>

      <p
        className={cn(
          'text-[11px] font-semibold uppercase tracking-[0.14em]',
          tone === 'amber' ? 'text-amber-700' : 'text-teal-700',
        )}
      >
        {tier} plan
      </p>

      <h3 className="mt-1.5 font-display text-lg font-semibold text-ink">{feature}</h3>

      {description && (
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-muted">{description}</p>
      )}

      <Link
        to="/billing"
        className={cn(
          'mt-5 inline-flex h-10 items-center justify-center rounded-xl px-5 text-sm font-medium',
          'text-white shadow-sm transition active:scale-[0.98]',
          tone === 'amber' ? 'bg-amber-500 hover:bg-amber-600' : 'bg-teal-600 hover:bg-teal-700',
        )}
      >
        See plans
      </Link>
    </div>
  )
}
