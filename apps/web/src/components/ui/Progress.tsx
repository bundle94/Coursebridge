import { useEffect, useRef, useState } from 'react'
import { cn } from '../../lib/cn'

export function Progress({
  value,
  className,
  tone = 'teal',
  showLabel,
  animateOnMount,
}: {
  value: number
  className?: string
  tone?: 'teal' | 'amber'
  showLabel?: boolean
  /**
   * Sweep up from zero when the bar first appears. Off by default: a bar that re-animates
   * every time a list re-renders is a distraction, so only the places that want the effect
   * ask for it.
   */
  animateOnMount?: boolean
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))

  const [shown, setShown] = useState(animateOnMount ? 0 : pct)
  const settled = useRef(!animateOnMount)

  useEffect(() => {
    if (settled.current) {
      setShown(pct)
      return
    }

    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      settled.current = true
      setShown(pct)
      return
    }

    // Two frames: the first commits the empty bar, the second gives the browser a width
    // to transition towards.
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        settled.current = true
        setShown(pct)
      }),
    )
    return () => cancelAnimationFrame(id)
  }, [pct])

  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-1000 ease-out motion-reduce:transition-none',
            tone === 'teal' ? 'bg-teal-600' : 'bg-amber-500',
          )}
          style={{ width: `${shown}%` }}
        />
      </div>
      {showLabel && (
        <span className="w-9 shrink-0 text-right text-[12px] font-semibold tabular-nums text-ink-muted">
          {pct}%
        </span>
      )}
    </div>
  )
}
