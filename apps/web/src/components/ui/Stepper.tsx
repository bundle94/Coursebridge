import { motion } from 'framer-motion'
import { Check } from 'lucide-react'
import { cn } from '../../lib/cn'

const EASE = [0.22, 1, 0.36, 1] as const

export interface Step {
  id: string
  title: string
}

/**
 * Progress through a staged form, as a row or as a rail down the side.
 *
 * Status is read three ways at once - the mark inside the circle, the colour, and the word
 * beside it - so the current step is obvious without relying on colour alone. The circles
 * are buttons when `onSelect` is given: a creator editing an existing course should not
 * have to click Next four times to reach the stage they came for.
 *
 * The vertical form is the better one for a long form: the rail can stay in view beside a
 * stage that scrolls, which a header cannot, and step titles get the width to be read
 * rather than truncated.
 */
export function Stepper({
  steps,
  current,
  onSelect,
  orientation = 'horizontal',
  className,
}: {
  steps: Step[]
  /** Index of the stage in progress. */
  current: number
  /** Omit to make the stepper display-only. */
  onSelect?: (index: number) => void
  orientation?: 'horizontal' | 'vertical'
  className?: string
}) {
  const vertical = orientation === 'vertical'

  return (
    <ol className={cn(vertical ? 'min-w-0' : 'flex min-w-0 overflow-x-auto pb-1', className)}>
      {steps.map((step, i) => {
        const done = i < current
        const active = i === current
        const label = done ? 'Completed' : active ? 'In progress' : 'Pending'

        const marker = (
          <span
            className={cn(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors duration-300',
              done && 'bg-teal-600 text-white',
              active && 'border-[3px] border-teal-600 bg-surface',
              !done && !active && 'bg-teal-100',
            )}
          >
            {/* Keyed on the state so the mark replays when a step changes hands. The
                spring is what makes moving between stages feel like the stepper reacted
                rather than simply repainted. */}
            {done && (
              <motion.span
                key="done"
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 22 }}
              >
                <Check className="h-4 w-4" strokeWidth={3} aria-hidden />
              </motion.span>
            )}
            {active && (
              <motion.span
                key="active"
                aria-hidden
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                className="h-2.5 w-2.5 rounded-full bg-teal-600"
              />
            )}
          </span>
        )

        /** The rail, drawn as a grey track with a teal fill that grows as you pass it. */
        const rail = (orientationClass: string) => (
          <span aria-hidden className={cn('overflow-hidden rounded-full bg-line', orientationClass)}>
            <motion.span
              initial={false}
              animate={vertical ? { scaleY: done ? 1 : 0 } : { scaleX: done ? 1 : 0 }}
              transition={{ duration: 0.45, ease: EASE }}
              style={{ transformOrigin: vertical ? 'top' : 'left' }}
              className="block h-full w-full rounded-full bg-teal-600"
            />
          </span>
        )

        const text = (
          <>
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
              Step {i + 1}
            </p>
            <p
              className={cn(
                'mt-0.5 font-display text-[14.5px] font-semibold',
                vertical ? 'leading-snug' : 'truncate',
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
          </>
        )

        if (vertical) {
          return (
            <li key={step.id} className="flex gap-3">
              {/* Marker and rail in their own column, so the rail stretches to whatever
                  height the step's text happens to need. */}
              <div className="flex flex-col items-center">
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

                {i < steps.length - 1 && rail('my-1.5 w-0.5 flex-1')}
              </div>

              {/* The padding is what gives the rail its length - the marker column
                  stretches to match this block, so a taller gap is a longer line. */}
              <div className={cn('min-w-0 flex-1', i < steps.length - 1 && 'pb-16')}>{text}</div>
            </li>
          )
        }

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
              {i < steps.length - 1 && rail('mx-2 h-0.5 min-w-4 flex-1')}
            </div>

            <div className="mt-3 pr-3">{text}</div>
          </li>
        )
      })}
    </ol>
  )
}
