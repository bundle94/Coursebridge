import { cn } from '../../lib/cn'
import type { SubscriptionTier } from '../../lib/types'

type Tone = 'neutral' | 'teal' | 'amber' | 'success' | 'muted'

const tones: Record<Tone, string> = {
  neutral: 'bg-sunken text-ink-muted border-line',
  teal: 'bg-teal-50 text-teal-700 border-teal-200',
  amber: 'bg-amber-50 text-amber-700 border-amber-200',
  success: 'bg-teal-600 text-white border-teal-600',
  muted: 'bg-transparent text-ink-faint border-line',
}

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: Tone
  className?: string
  children: React.ReactNode
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

export function TierBadge({ tier, className }: { tier: SubscriptionTier; className?: string }) {
  const tone: Tone = tier === 'Ultimate' ? 'amber' : tier === 'Pro' ? 'teal' : 'muted'
  return (
    <Badge tone={tone} className={className}>
      {tier}
    </Badge>
  )
}
