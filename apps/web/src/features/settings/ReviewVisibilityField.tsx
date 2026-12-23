import { Avatar } from '../../components/ui/Avatar'
import { StarRating } from '../../components/ui/StarRating'
import { cn } from '../../lib/cn'
import type { ReviewVisibility } from '../../lib/types'

const OPTIONS: { value: ReviewVisibility; label: string }[] = [
  { value: 'FullName', label: 'Full name' },
  { value: 'Initials', label: 'Initials' },
  { value: 'Anonymous', label: 'Anonymous' },
]

/** How a name reads once the preference is applied. Mirrors the server's own rule. */
function displayName(fullName: string, visibility: ReviewVisibility) {
  if (visibility === 'Anonymous') return 'Anonymous'
  if (visibility === 'FullName') return fullName

  const initials = fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())

  return initials.length ? `${initials.join('.')}.` : 'Anonymous'
}

/**
 * Picks how the user's name appears on reviews they write.
 *
 * Three choices rather than a two-way switch: showing your full name is the default and
 * has to stay reachable, so a binary control would have nowhere to put it. The preview
 * below removes any doubt about what each one actually looks like to other people.
 */
export function ReviewVisibilityField({
  value,
  onChange,
  fullName,
  avatarUrl,
}: {
  value: ReviewVisibility
  onChange: (next: ReviewVisibility) => void
  fullName: string
  avatarUrl?: string | null
}) {
  const anonymous = value === 'Anonymous'
  const shown = displayName(fullName, value)

  return (
    <div>
      <span className="label">Name on my reviews</span>

      <div
        role="radiogroup"
        aria-label="Name on my reviews"
        className="mt-1.5 grid gap-1 rounded-xl border border-line bg-surface p-1 sm:grid-cols-3"
      >
        {OPTIONS.map((option) => {
          const active = value === option.value
          // Each option shows the user's own name under that rule, not a stand-in.
          const example =
            option.value === 'Anonymous' ? 'No name at all' : displayName(fullName, option.value)

          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(option.value)}
              className={cn(
                'rounded-lg px-3 py-2 text-left transition',
                active ? 'bg-teal-600 text-white shadow-sm' : 'text-ink-muted hover:bg-sunken',
              )}
            >
              <span className="block text-[13px] font-medium">{option.label}</span>
              <span
                className={cn(
                  'mt-0.5 block text-[12px]',
                  active ? 'text-white/80' : 'text-ink-faint',
                )}
              >
                {example}
              </span>
            </button>
          )
        })}
      </div>

      <p className="mt-2 text-[13px] text-ink-faint">
        Applies to reviews you have already written as well as new ones. You always see your
        own name on your own review.
      </p>

      {/* The point of the preview: this is the row other students will actually read. */}
      <figure className="mt-3 rounded-xl border border-line bg-sunken/60 p-4">
        <figcaption className="mb-3 text-[12px] font-medium uppercase tracking-wide text-ink-faint">
          How others see it
        </figcaption>
        <div className="flex items-start gap-3">
          <Avatar
            name={anonymous ? '?' : shown}
            src={anonymous || value === 'Initials' ? null : avatarUrl}
            size="sm"
          />
          <div className="min-w-0">
            <p className="text-[14px] font-medium text-ink">{shown}</p>
            <div className="mt-1">
              <StarRating value={5} size="sm" />
            </div>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-muted">
              Clear explanations and the exercises actually build on each other.
            </p>
          </div>
        </div>
      </figure>
    </div>
  )
}
