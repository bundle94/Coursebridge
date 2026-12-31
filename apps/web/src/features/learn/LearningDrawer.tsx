import { useEffect, useState } from 'react'
import { Drawer } from '../../components/ui/Drawer'
import { Skeleton } from '../../components/ui/Skeleton'
import { Pagination } from '../../components/ui/Pagination'
import { Select } from '../../components/ui/Select'
import { WeekStrip } from './WeekStrip'
import { LearningListRow } from './LearningListRow'
import { enrollmentsApi } from '../../api/endpoints'
import { useLearningDrawer } from '../../store/learningDrawer'
import { cn } from '../../lib/cn'
import type {
  EnrolledCourse, EnrolmentCounts, EnrolmentFilter, EnrolmentSort, LearningWeek,
} from '../../lib/types'

/**
 * Deliberately smaller than the page's own list. The drawer is one column in a panel
 * that also carries tabs, a sort control and the pager itself, so ten rows pushed the
 * controls out of view - and with a catalogue this size a page size of ten meant the
 * pager could never appear at all.
 */
const PAGE_SIZE = 4

const TABS: { id: EnrolmentFilter; label: string; count: (c: EnrolmentCounts) => number }[] = [
  { id: 'All', label: 'All', count: (c) => c.all },
  { id: 'InProgress', label: 'In progress', count: (c) => c.inProgress },
  { id: 'Completed', label: 'Completed', count: (c) => c.completed },
]

const SORTS: { key: EnrolmentSort; label: string }[] = [
  { key: 'LastWatched', label: 'Last watched' },
  { key: 'RecentlyEnrolled', label: 'Recently enrolled' },
  { key: 'Progress', label: 'Furthest along' },
  { key: 'Title', label: 'Title' },
]

/**
 * My learning, minus the stat row, as a slide-over.
 *
 * Always a list: the drawer is too narrow for the card grid, so there is no layout toggle
 * to offer. The filters are the settings-page tabs rather than My learning's pills,
 * because here they are the panel's only navigation.
 */
export function LearningDrawer() {
  const open = useLearningDrawer((s) => s.open)
  const onClose = useLearningDrawer((s) => s.hide)

  const [week, setWeek] = useState<LearningWeek | null>(null)
  const [filter, setFilter] = useState<EnrolmentFilter>('All')
  const [sort, setSort] = useState<EnrolmentSort>('LastWatched')
  const [page, setPage] = useState(1)

  // Keyed by the query it answers, so a stale response cannot overwrite a newer one and
  // switching tabs reads as loading without the effect having to blank the state first.
  const queryKey = `${filter}|${sort}|${page}|${open}`
  const [loaded, setLoaded] = useState<{
    key: string; items: EnrolledCourse[]; total: number; counts: EnrolmentCounts
  } | null>(null)

  useEffect(() => {
    if (!open) return
    let current = true

    void enrollmentsApi
      .mine({ filter, sort, page, pageSize: PAGE_SIZE })
      .then((r) => current && setLoaded({
        key: queryKey, items: r.items, total: r.total, counts: r.counts,
      }))
      .catch(() => current && setLoaded({
        key: queryKey, items: [], total: 0, counts: { all: 0, inProgress: 0, completed: 0 },
      }))

    return () => {
      current = false
    }
  }, [open, filter, sort, page, queryKey])

  // Separate from the list: the week does not change when you page or re-sort, so it is
  // fetched when the panel opens and left alone after that.
  useEffect(() => {
    if (!open) return
    let active = true
    void enrollmentsApi
      .week()
      .then((r) => active && setWeek(r))
      .catch(() => active && setWeek(null))
    return () => {
      active = false
    }
  }, [open])

  const data = loaded?.key === queryKey ? loaded : null

  const choose = (next: EnrolmentFilter) => {
    setFilter(next)
    setPage(1)
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="My learning"
      description="Everything you are enrolled in, and how far through you are."
      widthPercent={60}
    >
      <div role="tablist" aria-label="Enrolments" className="flex gap-1 border-b border-line">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            role="tab"
            aria-selected={filter === entry.id}
            onClick={() => choose(entry.id)}
            className={cn(
              'border-b-2 px-4 py-2.5 text-[14px] font-medium transition',
              filter === entry.id
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-ink-muted hover:border-line hover:text-ink',
            )}
          >
            {entry.label}
            {data && (
              <span
                className={cn('ml-1.5', filter === entry.id ? 'text-teal-600' : 'text-ink-faint')}
              >
                {entry.count(data.counts)}
              </span>
            )}
          </button>
        ))}
      </div>

      {data === null ? (
        <div className="mt-4 space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        // An empty tab shows nothing at all - no message, and no sort control for a list
        // that is not there. The tabs above carry the counts, so the emptiness is already
        // accounted for and a panel saying "nothing here" only repeats them.
        null
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {/* Same 13px as the Sort label, so the whole row reads as one line of controls. */}
            <span className="text-[13px] font-medium text-ink">This week</span>
            <span className="text-[13px] text-ink-faint">
              {week ? `${week.activeDays} active ${week.activeDays === 1 ? 'day' : 'days'}` : ''}
            </span>

            <span id="drawer-sort-label" className="ml-auto text-[13px] text-ink-faint">Sort</span>
            <Select
              id="drawer-sort"
              ariaLabel="Sort"
              className="w-[180px]"
              value={sort}
              options={SORTS.map((o) => ({ value: o.key, label: o.label }))}
              onChange={(next) => {
                setSort(next)
                setPage(1)
              }}
            />
          </div>

          {week && <WeekStrip week={week} />}

          {/* No divider class: each row draws its own bottom border. */}
          <ul className="mt-2">
            {data.items.map((item) => (
              <LearningListRow key={item.course.id} item={item} onNavigate={onClose} />
            ))}
          </ul>
        </>
      )}

      {data && data.total > PAGE_SIZE && (
        <Pagination
          className="mt-5 border-t border-line pt-5"
          page={page}
          pageCount={Math.max(1, Math.ceil(data.total / PAGE_SIZE))}
          total={data.total}
          pageSize={PAGE_SIZE}
          itemLabel="courses"
          onChange={setPage}
        />
      )}
    </Drawer>
  )
}
