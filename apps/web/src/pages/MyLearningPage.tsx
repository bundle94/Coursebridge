import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BookOpen, CalendarCheck, CheckCircle2, Clock, Compass, LayoutGrid, List, PlayCircle,
} from 'lucide-react'
import { PageHeader } from '../components/AppShell'
import { Button } from '../components/ui/Button'
import { CourseCard } from '../components/CourseCard'
import { CourseCardSkeleton, Skeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/ui/EmptyState'
import { Pagination } from '../components/ui/Pagination'
import { Select } from '../components/ui/Select'
import { LearningListRow } from '../features/learn/LearningListRow'
import { enrollmentsApi } from '../api/endpoints'
import { watchTime } from '../lib/format'
import { cn } from '../lib/cn'
import type {
  EnrolledCourse, EnrolmentCounts, EnrolmentFilter, EnrolmentSort, LearningStats,
} from '../lib/types'

const PAGE_SIZE = 12
const VIEW_KEY = 'cb:learning-view'

const FILTERS: { key: EnrolmentFilter; label: string; count: (c: EnrolmentCounts) => number }[] = [
  { key: 'All', label: 'All', count: (c) => c.all },
  { key: 'InProgress', label: 'In progress', count: (c) => c.inProgress },
  { key: 'Completed', label: 'Completed', count: (c) => c.completed },
]

const SORTS: { key: EnrolmentSort; label: string }[] = [
  { key: 'LastWatched', label: 'Last watched' },
  { key: 'RecentlyEnrolled', label: 'Recently enrolled' },
  { key: 'Progress', label: 'Furthest along' },
  { key: 'Title', label: 'Title' },
]

export function MyLearningPage() {
  const [data, setData] = useState<{
    items: EnrolledCourse[]; total: number; counts: EnrolmentCounts
  } | null>(null)
  const [stats, setStats] = useState<LearningStats | null>(null)

  const [filter, setFilter] = useState<EnrolmentFilter>('All')
  const [sort, setSort] = useState<EnrolmentSort>('LastWatched')
  const [page, setPage] = useState(1)

  // Remembered per device, because it is a reading preference rather than account data.
  const [view, setView] = useState<'grid' | 'list'>(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'
    } catch {
      return 'grid'
    }
  })

  useEffect(() => {
    setData(null)
    void enrollmentsApi
      .mine({ filter, sort, page, pageSize: PAGE_SIZE })
      .then((r) => setData({ items: r.items, total: r.total, counts: r.counts }))
      .catch(() => setData({ items: [], total: 0, counts: { all: 0, inProgress: 0, completed: 0 } }))
  }, [filter, sort, page])

  useEffect(() => {
    void enrollmentsApi.stats().then(setStats).catch(() => setStats(null))
  }, [])

  const chooseView = (next: 'grid' | 'list') => {
    setView(next)
    try {
      localStorage.setItem(VIEW_KEY, next)
    } catch {
      /* a remembered layout is not worth failing over */
    }
  }

  const onFilter = (next: EnrolmentFilter) => {
    setFilter(next)
    setPage(1)
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="My learning"
        description="Everything you are enrolled in, and how far through you are."
        actions={
          <Link to="/app/browse">
            <Button variant="secondary" icon={<Compass className="h-4 w-4" />}>Find more</Button>
          </Link>
        }
      />

      <LearningSummary stats={stats} />

      {/* Controls */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((option) => (
            <button
              key={option.key}
              onClick={() => onFilter(option.key)}
              aria-pressed={filter === option.key}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition',
                filter === option.key
                  ? 'border-teal-600 bg-teal-600 text-white'
                  : 'border-line bg-surface text-ink-muted hover:border-teal-300 hover:text-teal-700',
              )}
            >
              {option.label}
              {data && (
                <span className={cn('ml-1.5', filter === option.key ? 'text-teal-100' : 'text-ink-faint')}>
                  {option.count(data.counts)}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <span className="text-[13px] text-ink-faint">Sort</span>
          <Select
            id="sort"
            ariaLabel="Sort"
            className="w-[180px]"
            value={sort}
            options={SORTS.map((o) => ({ value: o.key, label: o.label }))}
            onChange={(next) => {
              setSort(next)
              setPage(1)
            }}
          />

          <div role="group" aria-label="Layout" className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
            <button
              onClick={() => chooseView('grid')}
              aria-label="Grid view"
              aria-pressed={view === 'grid'}
              className={cn('rounded-lg p-1.5 transition', view === 'grid' ? 'bg-teal-600 text-white' : 'text-ink-muted hover:bg-sunken')}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              onClick={() => chooseView('list')}
              aria-label="List view"
              aria-pressed={view === 'list'}
              className={cn('rounded-lg p-1.5 transition', view === 'list' ? 'bg-teal-600 text-white' : 'text-ink-muted hover:bg-sunken')}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {data === null ? (
        view === 'grid' ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => <CourseCardSkeleton key={i} />)}
          </div>
        ) : (
          <div className="card space-y-3 p-5">
            <Skeleton className="h-5 w-1/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        )
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" />}
          title={filter === 'All' ? 'Nothing enrolled yet' : 'Nothing here'}
          description={
            filter === 'All'
              ? 'Find a course and it will show up here with your progress.'
              : 'Switch the filter to see the rest of your courses.'
          }
          action={
            filter === 'All' && (
              <Link to="/app/browse"><Button>Browse the catalogue</Button></Link>
            )
          }
        />
      ) : view === 'grid' ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((item) => (
            <div key={item.course.id} className="flex flex-col">
              <CourseCard course={item.course} state={item.state} />
              <NextUp item={item} />
            </div>
          ))}
        </div>
      ) : (
        <div className="card overflow-hidden">
          <ul>
            {data.items.map((item) => <LearningListRow key={item.course.id} item={item} />)}
          </ul>
        </div>
      )}

      {data && data.total > PAGE_SIZE && (
        <Pagination
          className="mt-6 border-t border-line pt-6"
          page={page}
          pageCount={Math.max(1, Math.ceil(data.total / PAGE_SIZE))}
          total={data.total}
          pageSize={PAGE_SIZE}
          itemLabel="courses"
          onChange={(next) => {
            setPage(next)
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
        />
      )}
    </div>
  )
}

/** Watch time and totals. Hidden entirely until there is something to say. */
function LearningSummary({ stats }: { stats: LearningStats | null }) {
  if (!stats || (stats.secondsAllTime === 0 && stats.lessonsCompleted === 0)) return null

  return (
    <div className="mb-3 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
      <Stat
        icon={<Clock className="h-4 w-4" />}
        label="Watched this month"
        value={watchTime(stats.secondsThisMonth)}
        hint={stats.secondsAllTime > stats.secondsThisMonth ? `${watchTime(stats.secondsAllTime)} all time` : undefined}
      />
      <Stat
        icon={<CalendarCheck className="h-4 w-4" />}
        label="Active days"
        value={String(stats.activeDaysThisMonth)}
        hint="This month"
      />
      <Stat
        icon={<CheckCircle2 className="h-4 w-4" />}
        label="Lessons done"
        value={String(stats.lessonsCompleted)}
      />
      <Stat
        icon={<BookOpen className="h-4 w-4" />}
        label="Courses finished"
        value={String(stats.coursesCompleted)}
      />
    </div>
  )
}

function Stat({
  icon, label, value, hint,
}: { icon: React.ReactNode; label: string; value: string; hint?: string }) {
  return (
    <div className="card px-4 py-3.5">
      <div className="flex items-center gap-1.5 text-ink-faint">
        {icon}
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em]">{label}</span>
      </div>
      <p className="mt-1.5 font-display text-[22px] font-semibold leading-none text-ink">{value}</p>
      {hint && <p className="mt-1.5 text-[12px] text-ink-faint">{hint}</p>}
    </div>
  )
}

/**
 * The next lesson, linked straight into the player.
 *
 * The card above it leads to the course page, which is the right destination when you are
 * deciding. This one is for when you have already decided, which on this page is most of
 * the time.
 */
function NextUp({ item }: { item: EnrolledCourse }) {
  if (!item.state.nextLessonId || !item.nextLessonTitle) return null

  return (
    <Link
      to={`/app/courses/${item.course.id}/learn/${item.state.nextLessonId}`}
      className="mt-2 flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2
                 text-[13px] text-ink-muted transition hover:border-teal-300 hover:text-teal-700"
    >
      <PlayCircle className="h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1 truncate">
        <span className="text-ink-faint">Next:</span> {item.nextLessonTitle}
      </span>
    </Link>
  )
}
