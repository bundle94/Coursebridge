import { Check } from 'lucide-react'
import { cn } from '../../lib/cn'

export interface Step {
  id: string
  title: string
}

/**
 * Horizontal progress through a staged form.
 *
 * Status is read three ways at once - the mark inside the circle, the colour, and the word
 * underneath - so the current step is obvious without relying on colour alone. The circles
 * are buttons when `onSelect` is given: a creator editing an existing course should not
 * have to click Next four times to reach the stage they came for.
 */
export function Stepper({
  steps,
  current,
  onSelect,
  className,
}: {
  steps: Step[]
  /** Index of the stage in progress. */
  current: number
  /** Omit to make the stepper display-only. */
  onSelect?: (index: number) => void
  className?: string
}) {
  return (
    <ol className={cn('flex min-w-0 overflow-x-auto pb-1', className)}>
      {steps.map((step, i) => {
        const done = i < current
        const active = i === current
        const label = done ? 'Completed' : active ? 'In progress' : 'Pending'

        const marker = (
          <span
            className={cn(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors',
              done && 'bg-teal-600 text-white',
              active && 'border-[3px] border-teal-600 bg-surface',
              !done && !active && 'bg-teal-100',
            )}
          >
            {done && <Check className="h-4 w-4" strokeWidth={3} aria-hidden />}
            {active && <span className="h-2.5 w-2.5 rounded-full bg-teal-600" aria-hidden />}
          </span>
        )

        return (
          <li key={step.id} className="flex min-w-[130px] flex-1 flex-col">
            <div className="flex items-center">
              {onSelect ? (
                <button
                  type="button"
                  onClick={() => onSelect(i)}
                  aria-current={active ? 'step' : undefined}
                  aria-label={`${step.title} — ${label}`}
                  className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
                >
                  {marker}
                </button>
              ) : (
                marker
              )}

              {/* The rail to the next step, filled only as far as you have got. */}
              {i < steps.length - 1 && (
                <span
                  aria-hidden
                  className={cn(
                    'mx-2 h-0.5 min-w-4 flex-1 rounded-full',
                    done ? 'bg-teal-600' : 'bg-line',
                  )}
                />
              )}
            </div>

            <div className="mt-3 pr-3">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
                Step {i + 1}
              </p>
              <p
                className={cn(
                  'mt-0.5 truncate font-display text-[14.5px] font-semibold',
                  active || done ? 'text-ink' : 'text-ink-muted',
                )}
              >
                {step.title}
              </p>
              <p
                className={cn(
                  'mt-0.5 text-[11.5px] font-medium',
                  done && 'text-teal-700',
                  active && 'text-amber-700',
                  !done && !active && 'text-ink-faint',
                )}
              >
                {label}
              </p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
