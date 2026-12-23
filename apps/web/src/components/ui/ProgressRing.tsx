import { useEffect, useRef, useState } from 'react'
import { cn } from '../../lib/cn'

/**
 * Circular progress, with the arc sweeping up to its value on first paint.
 *
 * Drawn as an SVG stroke rather than with conic-gradient so the cap can be rounded and the
 * sweep animated by a single `stroke-dashoffset` transition - one compositor-friendly
 * property, no repaint per frame.
 */
export function ProgressRing({
  value,
  size = 84,
  thickness = 7,
  className,
  label,
}: {
  /** 0-100. Clamped, so a bad figure cannot draw outside the ring. */
  value: number
  size?: number
  thickness?: number
  className?: string
  /** Overrides the percentage in the middle. */
  label?: string
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  const radius = (size - thickness) / 2
  const circumference = 2 * Math.PI * radius

  // Starts empty and animates to the real figure once mounted. Anyone who has asked for
  // reduced motion gets the final state immediately instead.
  const [shown, setShown] = useState(0)
  const settled = useRef(false)

  useEffect(() => {
    if (settled.current) {
      setShown(pct)
      return
    }

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      settled.current = true
      setShown(pct)
      return
    }

    // Two frames: the first commits the zero state, the second gives the browser
    // something to transition to.
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        settled.current = true
        setShown(pct)
      }),
    )
    return () => cancelAnimationFrame(id)
  }, [pct])

  return (
    <div
      className={cn('relative shrink-0', className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${pct}% complete`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={thickness}
          className="stroke-line"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference - (circumference * shown) / 100}
          className="stroke-teal-600 transition-[stroke-dashoffset] duration-1000 ease-out
                     motion-reduce:transition-none"
        />
      </svg>

      <span className="absolute inset-0 flex items-center justify-center">
        <span className="font-display text-[17px] font-semibold tabular-nums text-ink">
          {label ?? `${pct}%`}
        </span>
      </span>
    </div>
  )
}
