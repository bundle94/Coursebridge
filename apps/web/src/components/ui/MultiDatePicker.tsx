import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '../../lib/cn'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** Local calendar day as YYYY-MM-DD. Never an ISO instant: a date here has no time. */
const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

const shortLabel = (key: string) =>
  new Date(`${key}T12:00:00`).toLocaleDateString('en-IE', { day: '2-digit', month: '2-digit', year: 'numeric' })

/**
 * Builds the six-week grid a month is drawn on, Monday first, padded from the
 * neighbouring months so every row has seven cells.
 */
function monthGrid(year: number, month: number) {
  const first = new Date(year, month, 1)
  // getDay() is Sunday-first; shift so Monday is 0.
  const lead = (first.getDay() + 6) % 7
  const start = new Date(year, month, 1 - lead)

  return Array.from({ length: 42 }, (_, i) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    return { date, key: dayKey(date), inMonth: date.getMonth() === month }
  })
}

/**
 * Picks any number of calendar days.
 *
 * Days are held as YYYY-MM-DD strings rather than Date objects: the caller pairs them
 * with a separate time, and a Date would carry a time of its own that has to be
 * normalised at every comparison.
 */
export function MultiDatePicker({
  value,
  onChange,
  min,
  max,
  label,
  hint,
  placeholder = 'Pick the dates',
}: {
  value: string[]
  onChange: (next: string[]) => void
  /** Earliest selectable day, inclusive. Defaults to today - no scheduling into the past. */
  min?: string
  /** Most days that may be chosen at once. */
  max?: number
  label?: string
  hint?: string
  placeholder?: string
}) {
  const [open, setOpen] = useState(false)
  const today = useMemo(() => dayKey(new Date()), [])
  const floor = min ?? today

  // Open on the first chosen month, or this one.
  const [view, setView] = useState(() => {
    const anchor = value.length ? new Date(`${[...value].sort()[0]}T12:00:00`) : new Date()
    return { year: anchor.getFullYear(), month: anchor.getMonth() }
  })

  const wrap = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  // The picker is tall and often sits near the bottom of a modal, where opening downwards
  // puts the grid off-screen. Decided when it opens, from where the field actually is.
  const [dropUp, setDropUp] = useState(false)
  const PANEL_HEIGHT = 400

  const toggleOpen = () => {
    if (!open) {
      const box = trigger.current?.getBoundingClientRect()
      const below = box ? window.innerHeight - box.bottom : PANEL_HEIGHT
      setDropUp(below < PANEL_HEIGHT && box !== undefined && box.top > below)
    }
    setOpen((v) => !v)
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const selected = useMemo(() => new Set(value), [value])
  const cells = useMemo(() => monthGrid(view.year, view.month), [view.year, view.month])
  const atLimit = max !== undefined && value.length >= max

  const toggle = (key: string) => {
    if (selected.has(key)) onChange(value.filter((d) => d !== key))
    else if (!atLimit) onChange([...value, key].sort())
  }

  const shift = (by: number) =>
    setView((v) => {
      const next = new Date(v.year, v.month + by, 1)
      return { year: next.getFullYear(), month: next.getMonth() }
    })

  const sorted = [...value].sort()
  const summary =
    sorted.length === 0
      ? placeholder
      : sorted.length === 1
        ? shortLabel(sorted[0])
        : `${shortLabel(sorted[0])} – ${shortLabel(sorted[sorted.length - 1])} · ${sorted.length} dates`

  return (
    <div ref={wrap} className="relative">
      {label && <span className="label">{label}</span>}

      <button
        ref={trigger}
        type="button"
        onClick={toggleOpen}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="field flex w-full items-center gap-2.5 text-left"
      >
        <CalendarDays className="h-4 w-4 shrink-0 text-ink-faint" />
        <span className={cn('min-w-0 flex-1 truncate', sorted.length === 0 && 'text-ink-faint')}>
          {summary}
        </span>
      </button>

      {hint && <p className="mt-1 text-[12.5px] text-ink-faint">{hint}</p>}

      {open && (
        <div
          role="dialog"
          aria-label="Choose dates"
          className={cn(
            'absolute left-0 z-40 w-[320px] rounded-2xl border border-line bg-surface p-4 shadow-lift',
            dropUp ? 'bottom-full mb-2' : 'top-full mt-2',
          )}
        >
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() => shift(-1)}
              aria-label="Previous month"
              className="rounded-lg p-1.5 text-ink-muted transition hover:bg-sunken hover:text-ink"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-display text-[15px] font-semibold text-ink">
              {MONTHS[view.month]} {view.year}
            </span>
            <button
              type="button"
              onClick={() => shift(1)}
              aria-label="Next month"
              className="rounded-lg p-1.5 text-ink-muted transition hover:bg-sunken hover:text-ink"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {WEEKDAYS.map((day) => (
              <span key={day} className="py-1 text-center text-[11.5px] font-semibold text-ink-faint">
                {day}
              </span>
            ))}

            {cells.map(({ date, key, inMonth }) => {
              const isSelected = selected.has(key)
              const past = key < floor
              // A full set still lets you deselect, just not add.
              const blocked = past || (atLimit && !isSelected)

              return (
                <button
                  key={key}
                  type="button"
                  disabled={blocked}
                  onClick={() => toggle(key)}
                  aria-pressed={isSelected}
                  aria-label={date.toLocaleDateString('en-IE', {
                    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
                  })}
                  className={cn(
                    'h-9 rounded-lg text-[13px] tabular-nums transition',
                    isSelected
                      ? 'bg-teal-600 font-semibold text-white'
                      : blocked
                        ? 'cursor-not-allowed text-ink-faint/50'
                        : inMonth
                          ? 'text-ink hover:bg-sunken'
                          : 'text-ink-faint hover:bg-sunken',
                    key === today && !isSelected && 'ring-1 ring-inset ring-teal-500/50',
                  )}
                >
                  {date.getDate()}
                </button>
              )
            })}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
            <span className="text-[12.5px] text-ink-faint">
              {value.length} selected{max !== undefined && ` of ${max}`}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onChange([])}
                disabled={value.length === 0}
                className="rounded-lg px-2.5 py-1 text-[13px] font-medium text-ink-muted transition
                           hover:bg-sunken hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg bg-teal-600 px-3 py-1 text-[13px] font-medium text-white transition hover:bg-teal-700"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
