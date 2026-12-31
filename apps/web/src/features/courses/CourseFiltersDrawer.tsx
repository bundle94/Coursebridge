import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { Drawer } from '../../components/ui/Drawer'
import { Button } from '../../components/ui/Button'
import { Checkbox } from '../../components/ui/Field'
import { cn } from '../../lib/cn'
import type { CategoryCount } from '../../api/endpoints'

/** Runtime buckets. The keys are the API's; the labels are the reader's. */
const DURATIONS: { key: string; label: string }[] = [
  { key: 'lt10', label: '< 10 mins' },
  { key: '10to30', label: '10 - 30 mins' },
  { key: '30to60', label: '30 - 60 mins' },
  { key: '1to2', label: '1 - 2 hours' },
  { key: '2to3', label: '2 - 3 hours' },
  { key: 'gt3', label: '3+ hours' },
]

/** Free, paid, or - with neither pill on - no opinion either way. */
export type PriceFilter = 'all' | 'free' | 'paid'

export interface CourseFilters {
  q: string
  durations: string[]
  categories: string[]
  price: PriceFilter
}

/**
 * Search and filters as one panel.
 *
 * Everything is edited against a local draft and only applied on "Show results", so
 * ticking four boxes is four decisions and one page load rather than four. The panel is
 * seeded from the live filters each time it opens, so cancelling simply means closing it.
 */
export function CourseFiltersDrawer({
  open,
  onClose,
  categories,
  current,
  onApply,
}: {
  open: boolean
  onClose: () => void
  categories: CategoryCount[]
  current: CourseFilters
  onApply: (next: CourseFilters) => void
}) {
  // Keyed on the open flag so reopening starts from what is actually applied, without an
  // effect that would blank what is being typed on every keystroke.
  const [draft, setDraft] = useState<{ key: boolean } & CourseFilters>({
    key: open, ...current,
  })
  const live = draft.key === open ? draft : { key: open, ...current }

  // Focus belongs on the text field the moment the panel appears.
  const [box, setBox] = useState<HTMLInputElement | null>(null)
  useEffect(() => {
    if (open && box) box.focus()
  }, [open, box])

  const set = (patch: Partial<CourseFilters>) => setDraft({ ...live, ...patch })

  const toggle = (list: string[], value: string) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value]

  const reset = () => setDraft({ key: open, q: '', durations: [], categories: [], price: 'all' })

  // Pressing the pill that is already on clears it: the API asks a yes/no question about
  // price, so "both" and "neither" are the same request, and one of them has to go.
  const pickPrice = (value: Exclude<PriceFilter, 'all'>) =>
    set({ price: live.price === value ? 'all' : value })

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Courses filters"
      widthPercent={34}
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="secondary" onClick={reset}>Reset</Button>
          <Button
            onClick={() => {
              onApply({
                q: live.q,
                durations: live.durations,
                categories: live.categories,
                price: live.price,
              })
              onClose()
            }}
          >
            Show results
          </Button>
        </div>
      }
    >
      <section>
        <h3 className="mb-3 font-display text-[16px] font-semibold text-ink">Search</h3>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <input
            ref={setBox}
            value={live.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder="Search by title, topic or description"
            aria-label="Search courses"
            className="field pl-10"
          />
        </div>
      </section>

      <section className="mt-7">
        <h3 className="mb-3 font-display text-[16px] font-semibold text-ink">Price</h3>
        <div role="group" aria-label="Filter by price" className="flex flex-wrap gap-2">
          {(['free', 'paid'] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => pickPrice(option)}
              aria-pressed={live.price === option}
              className={cn(
                'rounded-full border px-4 py-1.5 text-[13.5px] font-medium capitalize transition',
                live.price === option
                  ? 'border-teal-600 bg-teal-600 text-white'
                  : 'border-line bg-surface text-ink-muted hover:border-teal-300 hover:text-teal-700',
              )}
            >
              {option}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[12.5px] text-ink-faint">Leave both off to see either.</p>
      </section>

      <section className="mt-7">
        <h3 className="mb-3 font-display text-[16px] font-semibold text-ink">Time to complete</h3>
        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
          {DURATIONS.map((option) => (
            <Checkbox
              key={option.key}
              label={option.label}
              checked={live.durations.includes(option.key)}
              onChange={() => set({ durations: toggle(live.durations, option.key) })}
            />
          ))}
        </div>
      </section>

      {categories.length > 0 && (
        <section className="mt-7">
          <h3 className="mb-3 font-display text-[16px] font-semibold text-ink">Categories</h3>
          <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
            {categories.map((entry) => (
              <Checkbox
                key={entry.name}
                label={entry.name}
                description={`${entry.count} ${entry.count === 1 ? 'course' : 'courses'}`}
                checked={live.categories.includes(entry.name)}
                onChange={() => set({ categories: toggle(live.categories, entry.name) })}
              />
            ))}
          </div>
        </section>
      )}
    </Drawer>
  )
}
