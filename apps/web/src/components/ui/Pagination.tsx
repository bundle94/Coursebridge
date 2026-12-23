import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '../../lib/cn'

/**
 * Builds the page list with ellipses: always the first and last page, a window around the
 * current one, and gaps marked as null.
 *   1 … 4 [5] 6 … 20
 */
export function pageItems(current: number, total: number, window = 1): (number | null)[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)

  const pages = new Set<number>([1, total])
  for (let p = current - window; p <= current + window; p++) {
    if (p >= 1 && p <= total) pages.add(p)
  }
  // Keep the row a stable width near the ends rather than letting it shrink.
  if (current <= 3) [2, 3, 4].forEach((p) => p < total && pages.add(p))
  if (current >= total - 2) [total - 1, total - 2, total - 3].forEach((p) => p > 1 && pages.add(p))

  const sorted = [...pages].sort((a, b) => a - b)
  const withGaps: (number | null)[] = []

  sorted.forEach((page, index) => {
    if (index > 0 && page - sorted[index - 1] > 1) withGaps.push(null)
    withGaps.push(page)
  })

  return withGaps
}

export function Pagination({
  page,
  pageCount,
  total,
  pageSize,
  onChange,
  className,
  itemLabel = 'results',
}: {
  page: number
  pageCount: number
  /** Total matching items, for the "showing x-y of z" line. */
  total?: number
  pageSize?: number
  onChange: (page: number) => void
  className?: string
  itemLabel?: string
}) {
  if (pageCount <= 1) return null

  const items = pageItems(page, pageCount)
  const from = pageSize ? (page - 1) * pageSize + 1 : null
  const to = pageSize && total ? Math.min(page * pageSize, total) : null

  const arrow =
    'inline-flex h-9 items-center gap-1 rounded-lg border border-line bg-surface px-3 text-[13px] ' +
    'font-medium text-ink-muted transition hover:bg-sunken disabled:cursor-not-allowed ' +
    'disabled:opacity-40 disabled:hover:bg-surface'

  return (
    <nav
      aria-label="Pagination"
      className={cn('flex flex-wrap items-center justify-between gap-4', className)}
    >
      {from !== null && to !== null && total !== undefined ? (
        <p className="text-[13px] text-ink-faint">
          Showing <span className="font-medium text-ink-muted">{from}–{to}</span> of{' '}
          <span className="font-medium text-ink-muted">{total}</span> {itemLabel}
        </p>
      ) : (
        <span />
      )}

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChange(page - 1)}
          disabled={page <= 1}
          className={arrow}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Previous</span>
        </button>

        <ul className="flex items-center gap-1">
          {items.map((item, index) =>
            item === null ? (
              <li
                key={`gap-${index}`}
                aria-hidden
                className="px-1 text-[13px] text-ink-faint"
              >
                …
              </li>
            ) : (
              <li key={item}>
                <button
                  type="button"
                  onClick={() => onChange(item)}
                  aria-current={item === page ? 'page' : undefined}
                  aria-label={`Page ${item}`}
                  className={cn(
                    'h-9 min-w-9 rounded-lg px-2.5 text-[13px] font-medium tabular-nums transition',
                    item === page
                      ? 'bg-teal-600 text-white shadow-sm'
                      : 'border border-line bg-surface text-ink-muted hover:bg-sunken hover:text-ink',
                  )}
                >
                  {item}
                </button>
              </li>
            ),
          )}
        </ul>

        <button
          type="button"
          onClick={() => onChange(page + 1)}
          disabled={page >= pageCount}
          className={arrow}
          aria-label="Next page"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </nav>
  )
}
