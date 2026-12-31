import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookPlus, Radio, Star } from 'lucide-react'
import { PageHeader } from '../components/AppShell'
import { Button } from '../components/ui/Button'
import { TopPerformingCourses } from '../features/courses/TopPerformingCourses'
import { CoverArt, PlayBadge } from '../components/CourseCard'
import { ReviewStatusBadge } from '../components/ui/ReviewStatusBadge'
import { EmptyState } from '../components/ui/EmptyState'
import { Pagination } from '../components/ui/Pagination'
import { Skeleton } from '../components/ui/Skeleton'
import { coursesApi } from '../api/endpoints'
import { useAuth } from '../store/auth'
import { duration, money, shortDate } from '../lib/format'
import { cn } from '../lib/cn'
import type { CourseListItem } from '../lib/types'

const TABS = [
  { id: 'published', label: 'Published' },
  { id: 'drafts', label: 'Drafts' },
] as const

type TabId = (typeof TABS)[number]['id']

const PAGE_SIZE = 6

/**
 * The faces, the count and the date share one line, so the year is dropped for the
 * current year - it is the common case and it is what pushes the line into a wrap.
 */
const listDate = (iso: string) => {
  const date = new Date(iso)
  return date.getFullYear() === new Date().getFullYear()
    ? date.toLocaleDateString('en-IE', { day: 'numeric', month: 'short' })
    : shortDate(iso)
}

export function StudioPage() {
  const { can } = useAuth()
  const [courses, setCourses] = useState<CourseListItem[] | null>(null)

  useEffect(() => {
    void coursesApi.mine().then(setCourses).catch(() => setCourses([]))
  }, [])

  const [tab, setTab] = useState<TabId>('published')
  const [page, setPage] = useState(1)

  const published = (courses ?? []).filter((c) => c.isPublished)
  const drafts = (courses ?? []).filter((c) => !c.isPublished)
  const shown = tab === 'published' ? published : drafts

  // Clamped rather than reset in an effect: deleting the last course on page 3 lands on
  // page 2 by itself, and switching tab resets the page in the click handler.
  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE))
  const current = Math.min(page, pageCount)
  const visible = shown.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Creator studio"
        title="Your courses"
        description="Build the lessons, attach the videos and worksheets, then publish when it is ready."
        actions={
          <Link to="/app/studio/courses/new">
            <Button icon={<BookPlus className="h-4 w-4" />}>New course</Button>
          </Link>
        }
      />

      {/* Two columns from lg, the same shape and rail width as the course detail page,
          so the studio and the public page read as the same product. */}
      <div className="grid gap-x-2 lg:grid-cols-[1fr_340px] xl:grid-cols-[1fr_380px]">
        {/* Its own grid row, so the rail beside it can start level with the list card
            rather than level with the tabs. */}
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          {/* Published and drafts are two different jobs - one you promote, one you finish -
              so they get a tab each rather than one list with mixed badges. */}
          <div role="tablist" aria-label="Course status" className="mb-3 flex gap-1 border-b border-line">
            {TABS.map((entry) => (
              <button
                key={entry.id}
                role="tab"
                aria-selected={tab === entry.id}
                onClick={() => {
                  setTab(entry.id)
                  setPage(1)
                }}
                className={cn(
                  'border-b-2 px-4 py-2.5 text-[14px] font-medium transition',
                  tab === entry.id
                    ? 'border-teal-600 text-teal-700'
                    : 'border-transparent text-ink-muted hover:border-line hover:text-ink',
                )}
              >
                {entry.label}
                {courses !== null && (
                  <span className="ml-1.5 text-[12.5px] font-normal text-ink-faint">
                    {(entry.id === 'published' ? published : drafts).length}
                  </span>
                )}
              </button>
            ))}
          </div>

          {courses !== null && shown.length > 0 && (
            <p className="mb-2 text-[13px] text-ink-faint">
              {shown.length} {shown.length === 1 ? 'course' : 'courses'}
            </p>
          )}
        </div>

        <div className="min-w-0 lg:col-start-1 lg:row-start-2">
          {courses === null ? (
            <div className="card divide-y divide-line">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex gap-4 p-4">
                  <Skeleton className="h-[88px] w-[156px] shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1 space-y-2 py-1">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/3" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : courses.length === 0 ? (
            <EmptyState
              icon={<BookPlus className="h-5 w-5" />}
              title="No courses yet"
              description="A course needs a title, a description and at least one lesson. You can save a draft and come back to it."
              action={
                <Link to="/app/studio/courses/new">
                  <Button>Create your first course</Button>
                </Link>
              }
            />
          ) : shown.length === 0 ? (
            <EmptyState
              icon={<BookPlus className="h-5 w-5" />}
              title={tab === 'published' ? 'Nothing published yet' : 'No drafts'}
              description={
                tab === 'published'
                  ? 'A course lands here once it has been through review and published.'
                  : 'Everything you have made is published. A new course sits here until you publish it.'
              }
              action={
                tab === 'drafts' && (
                  <Link to="/app/studio/courses/new">
                    <Button>Start a course</Button>
                  </Link>
                )
              }
            />
          ) : (
            <ul className="card divide-y divide-line">
              {visible.map((course) => (
                <li key={course.id} className="flex flex-wrap items-start gap-4 p-4">
                  <Link
                    to={`/app/studio/courses/${course.id}`}
                    aria-label={`Manage ${course.title}`}
                    className="group relative aspect-[16/9] w-[156px] shrink-0 overflow-hidden rounded-xl"
                  >
                    <CoverArt
                      title={course.title}
                      category={course.category}
                      src={course.thumbnailUrl}
                      compact
                    />
                    <PlayBadge size="sm" />
                  </Link>

                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/app/studio/courses/${course.id}`}
                      className="font-display text-[16px] font-semibold leading-snug text-ink transition hover:text-teal-700"
                    >
                      {course.title}
                    </Link>

                    <p className="mt-0.5 text-[13.5px] text-ink-muted">
                      {course.category} · {course.lessonCount} lessons ·{' '}
                      {duration(course.totalDurationSeconds)}
                      {!course.isFree && ` · ${money(course.price, course.currency)}`}
                    </p>

                    {/* The rating, the enrolment count and the date on one line, where the
                        byline was. Only drafts carry a review state worth reading - on the
                        published tab the tab itself already says it. */}
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[13.5px] text-ink-faint">
                      {course.reviewCount > 0 && (
                        <span
                          className="flex shrink-0 items-center gap-1"
                          title={`${(course.averageRating ?? 0).toFixed(1)} from ${course.reviewCount} ${course.reviewCount === 1 ? 'review' : 'reviews'}`}
                        >
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          <span className="font-semibold text-ink">
                            {(course.averageRating ?? 0).toFixed(1)}
                          </span>
                          <span>({course.reviewCount})</span>
                        </span>
                      )}
                      <span>
                        {course.enrollmentCount} enrolled ·{' '}
                        {course.isPublished ? 'Released' : 'Created'} {listDate(course.createdAt)}
                      </span>
                      {!course.isPublished && (
                        <ReviewStatusBadge
                          status={course.reviewStatus}
                          isPublished={course.isPublished}
                        />
                      )}
                    </div>
                  </div>

                  <Link to={`/app/studio/courses/${course.id}`} className="shrink-0">
                    <Button variant="secondary" size="sm">
                      Manage
                    </Button>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {/* Hides itself at a single page, so a creator with three courses never sees it. */}
          <Pagination page={current} pageCount={pageCount} onChange={setPage} className="mt-3" />
        </div>

        <aside className="space-y-2 lg:col-start-2 lg:row-start-2 lg:sticky lg:top-24 lg:self-start">
          <TopPerformingCourses courses={courses} />
        </aside>
      </div>

      {!can('HostLiveClass') && (
        <div className="mt-7 flex flex-wrap items-center gap-4 rounded-2xl border border-teal-200 bg-teal-50/70 p-5">
          <Radio className="h-5 w-5 shrink-0 text-teal-700" />
          <p className="min-w-0 flex-1 text-[14px] leading-relaxed text-teal-900">
            <span className="font-semibold">Hosting live classes is part of Pro.</span> Run group
            sessions for your students in the browser, with screen sharing and a text side-channel.
          </p>
          <Link to="/billing">
            <Button size="sm">See plans</Button>
          </Link>
        </div>
      )}
    </div>
  )
}
