import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, BookOpen, CalendarCheck, GraduationCap, MessagesSquare, TrendingUp,
} from 'lucide-react'
import { PageHeader } from '../components/AppShell'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { CourseCard } from '../components/CourseCard'
import { CourseCardSkeleton, Skeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/ui/EmptyState'
import { coursesApi, enrollmentsApi } from '../api/endpoints'
import { useAuth } from '../store/auth'
import { AdminPage } from './AdminPage'
import { CourseTopics } from '../features/learn/CourseTopics'
import { ClassCalendar } from '../features/live/ClassCalendar'
import { NewForYou } from '../features/courses/NewForYou'
import { WatchTrend } from '../features/learn/WatchTrend'
import { duration, watchTime } from '../lib/format'
import { cn } from '../lib/cn'
import { useChartEntrance } from '../hooks/useChartEntrance'
import type { CourseListItem, EnrolledCourse, LearningStats } from '../lib/types'

export function OverviewPage() {
  const { user, can } = useAuth()
  // An administrator lands in the admin console. This page is built around your own
  // enrolments and authored courses, and an administrator has neither by design - it
  // rendered for them as two empty states and a button they should not press.
  const isAdmin = user?.role === 'Admin'
  const [enrolled, setEnrolled] = useState<EnrolledCourse[] | null>(null)
  const [authored, setAuthored] = useState<CourseListItem[] | null>(null)
  // The same figure My learning shows, so the two pages cannot disagree about it.
  const [stats, setStats] = useState<LearningStats | null>(null)

  const isCreator = can('ManageOwnCourses')

  useEffect(() => {
    // An admin renders a different page below; none of this is on it.
    if (isAdmin) return

    void (async () => {
      try {
        setEnrolled((await enrollmentsApi.mine()).items)
      } catch {
        setEnrolled([])
      }

      try {
        setStats(await enrollmentsApi.stats())
      } catch {
        // A missing figure shows as a dash; it is not worth an error.
      }
    })()
  }, [isAdmin])

  useEffect(() => {
    // Admins hold ManageOwnCourses so they can fix other people's courses, which makes
    // isCreator true for them - but they author nothing, so there is nothing to fetch.
    if (!isCreator || isAdmin) return
    void coursesApi.mine().then(setAuthored).catch(() => setAuthored([]))
  }, [isCreator, isAdmin])

  if (!user) return null
  if (isAdmin) return <AdminPage />

  const inProgress = (enrolled ?? []).filter(
    (e) => e.state.percentComplete > 0 && e.state.percentComplete < 100,
  )
  const continueWith = inProgress[0] ?? enrolled?.[0]
  // Enrolments decide what the page is shaped like - whether there is a course to resume,
  // a chart worth drawing, topics to break down - so they gate the skeleton.
  const loading = enrolled === null


  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow={greeting}
        title={`${user.firstName}, here is where you left off`}
      />

      {/* Continue strip */}
      {loading && <ContinueStripSkeleton />}

      {continueWith && (
        <section className="mb-8 overflow-hidden rounded-3xl border border-teal-200 bg-gradient-to-br from-teal-700 to-teal-800 text-white shadow-card">
          <div className="grain absolute opacity-20" aria-hidden />
          <div className="flex flex-wrap items-center gap-6 p-6 sm:p-8">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-300">
                Continue learning
              </p>
              <h2 className="mt-2 font-display text-[22px] font-semibold leading-snug sm:text-[26px]">
                {continueWith.course.title}
              </h2>
              <p className="mt-1.5 text-[14px] text-teal-100/80">
                {continueWith.state.lessonsCompleted} of {continueWith.state.lessonTotal} lessons ·{' '}
                {duration(continueWith.course.totalDurationSeconds)} total
              </p>

              <div className="mt-5 max-w-md">
                <ContinueBar value={continueWith.state.percentComplete} />
              </div>
            </div>

            <div className="flex items-center gap-3">
              {/* Whose course this is, level with the button beside it. */}
              <Avatar
                name={continueWith.course.creator.fullName}
                src={continueWith.course.creator.avatarUrl}
                size="cta"
                ring
              />

              <Link
                to={
                  continueWith.state.nextLessonId
                    ? `/app/courses/${continueWith.course.id}/learn/${continueWith.state.nextLessonId}`
                    : `/app/courses/${continueWith.course.id}/learn`
                }
              >
                <Button variant="accent" size="lg">
                  Resume
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Stat row */}
      <section className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={<BookOpen className="h-7 w-7" />}
          tone="teal"
          label="Enrolled"
          value={(enrolled?.length ?? 0).toString()}
          hint="courses"
          loading={loading}
        />
        <StatTile
          icon={<TrendingUp className="h-7 w-7" />}
          tone="amber"
          label="Watched"
          value={stats ? watchTime(stats.secondsAllTime) : '—'}
          hint="time spent, all courses"
          loading={stats === null}
        />
        <StatTile
          icon={<GraduationCap className="h-7 w-7" />}
          tone="violet"
          label="Completed"
          value={(enrolled ?? []).filter((e) => e.state.percentComplete === 100).length.toString()}
          hint="finished courses"
          loading={loading}
        />
        <StatTile
          icon={<CalendarCheck className="h-7 w-7" />}
          tone="sky"
          label="Active days"
          value={stats ? String(stats.activeDaysThisMonth) : '—'}
          hint="this month"
          loading={stats === null}
        />
      </section>

      {/*
        The rail widens only once the content column can spare it. At the lg breakpoint
        itself there is barely 1100px to share, and a 380px rail there ends up wider than
        the courses beside it.
      */}
      <div className="grid gap-4 lg:grid-cols-[1fr_340px] xl:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-8">
          {/* Creator block */}
          {isCreator && (
            <section>
              <SectionHeading
                title="Your courses"
                action={
                  <Link to="/app/studio" className="text-sm font-medium text-teal-700 hover:underline">
                    Open studio
                  </Link>
                }
              />
              {authored === null ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <CourseCardSkeleton />
                  <CourseCardSkeleton />
                </div>
              ) : authored.length === 0 ? (
                <EmptyState
                  icon={<GraduationCap className="h-5 w-5" />}
                  title="No courses yet"
                  description="Publish your first course and students can enrol straight away."
                  action={
                    <Link to="/app/studio/courses/new">
                      <Button>Create a course</Button>
                    </Link>
                  }
                />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {authored.slice(0, 4).map((course) => (
                    <CourseCard
                      key={course.id}
                      course={course}
                      to={`/app/studio/courses/${course.id}`}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Where the time has been going. Nothing to plot before the first enrolment,
              and nothing to say about whether there will be until the enrolments land. */}
          {loading ? <CardSkeleton bodyHeight="h-[260px]" /> : enrolled.length > 0 && <WatchTrend />}

          <NewForYou />

        </div>

        {/* Rail */}
        <aside className="space-y-4">
          {loading ? <CardSkeleton bodyHeight="h-[180px]" /> : <CourseTopics enrolled={enrolled} />}

          <ClassCalendar />


          {!can('ChatWithEnrolledCreator') && !can('ChatWithEnrolledStudents') && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5">
              <MessagesSquare className="h-5 w-5 text-amber-600" />
              <h3 className="mt-3 font-display text-[15px] font-semibold text-ink">
                Messaging is on Pro
              </h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-muted">
                Upgrade to message the creators behind the courses you are taking, and to join their
                live classes.
              </p>
              <Link to="/billing" className="mt-4 block">
                <Button variant="accent" size="sm" className="w-full">
                  See plans
                </Button>
              </Link>
            </div>
          )}

          {/*{enrolled && enrolled.length > 0 && (
            <div className="card p-5">
              <h3 className="mb-3 font-display text-[15px] font-semibold text-ink">Progress</h3>
              <ul className="space-y-3.5">
                {enrolled.slice(0, 5).map((item) => (
                  <li key={item.course.id}>
                    <p className="mb-1.5 truncate text-[13px] font-medium text-ink">
                      {item.course.title}
                    </p>
                    <Progress value={item.state.percentComplete} showLabel />
                  </li>
                ))}
              </ul>
            </div>
          )}*/}
        </aside>
      </div>

    </div>
  )
}

/**
 * A stand-in for the teal "continue learning" strip.
 *
 * Built in the strip's own colours rather than the page's grey, because the strip is the
 * first thing on the page: swapping a grey block for a teal one is a more noticeable jump
 * than the text simply resolving inside it.
 */
function ContinueStripSkeleton() {
  return (
    <section
      aria-hidden
      className="mb-8 overflow-hidden rounded-3xl border border-teal-200 bg-gradient-to-br
                 from-teal-700 to-teal-800 shadow-card"
    >
      <div className="flex flex-wrap items-center gap-6 p-6 sm:p-8">
        {/*
          Each wrapper is the exact line box of the text it stands in for - 17px eyebrow,
          36px heading, 21px sub-line - with a thinner bar centred inside. Matching the
          line boxes rather than the bars is what keeps the strip the same height before
          and after the data lands, so nothing below it moves.
        */}
        <div className="min-w-0 flex-1">
          <div className="flex h-[17px] items-center">
            <div className="h-3 w-32 rounded bg-white/20" />
          </div>
          <div className="mt-2 flex h-9 items-center">
            <div className="h-5 w-3/5 rounded bg-white/25" />
          </div>
          <div className="mt-1.5 flex h-[21px] items-center">
            <div className="h-3.5 w-48 rounded bg-white/15" />
          </div>
          <div className="mt-5 h-1.5 max-w-md rounded-full bg-teal-900/40" />
        </div>
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-full bg-white/20" />
          <div className="h-12 w-[133px] rounded-xl bg-white/20" />
        </div>
      </div>
    </section>
  )
}

/** A card-shaped placeholder: heading, subheading, then a block the size of the content. */
function CardSkeleton({ bodyHeight }: { bodyHeight: string }) {
  return (
    <section className="card p-5">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="mt-2 h-3 w-48" />
      <Skeleton className={cn('mt-5 w-full rounded-xl', bodyHeight)} />
    </section>
  )
}

/**
 * The hero's progress bar, sweeping up from zero on arrival.
 *
 * Its own component rather than the shared <Progress>: this one sits on the teal gradient,
 * so it needs the amber fill on a dark track instead of the page palette.
 */
function ContinueBar({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  const { entered, reduced } = useChartEntrance(String(pct))

  return (
    <div
      className="h-1.5 overflow-hidden rounded-full bg-teal-900/40"
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full rounded-full bg-amber-400"
        style={{
          width: `${entered ? pct : 0}%`,
          transition: reduced ? undefined : 'width 900ms cubic-bezier(0.33, 1, 0.68, 1)',
        }}
      />
    </div>
  )
}

function SectionHeading({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <h2 className="font-display text-[19px] font-semibold tracking-tight text-ink">{title}</h2>
      {action}
    </div>
  )
}

/**
 * Tinted icon chips, one tone per tile.
 *
 * The tones are decorative - they separate the tiles at a glance and carry no meaning, so
 * they are drawn from the brand ramps rather than the status colours, which are reserved
 * for saying whether something is actually good or bad.
 */
const statTones = {
  teal: 'bg-teal-50 text-teal-700',
  amber: 'bg-amber-50 text-amber-700',
  violet: 'bg-violet-50 text-violet-700',
  sky: 'bg-sky-50 text-sky-700',
} as const

function StatTile({
  icon,
  label,
  value,
  hint,
  tone = 'teal',
  loading,
}: {
  icon: React.ReactNode
  label: string
  value: string
  hint: string
  tone?: keyof typeof statTones
  /** Only the figure is unknown while loading - the chip, label and hint are all static. */
  loading?: boolean
}) {
  return (
    <div className="card flex items-center gap-3 p-4">
      <span
        aria-hidden
        className={cn(
          'flex h-14 w-14 shrink-0 items-center justify-center rounded-xl',
          statTones[tone],
        )}
      >
        {icon}
      </span>

      <div className="min-w-0">
        <p className="text-[12px] font-medium uppercase tracking-wide text-ink-faint">{label}</p>
        {loading ? (
          // Sized to the line it replaces, so the figure arriving does not move the card.
          <Skeleton className="my-[5px] h-[18px] w-16 rounded" />
        ) : (
          <p className="font-display text-[22px] font-semibold leading-tight tracking-tight text-ink">
            {value}
          </p>
        )}
        <p className="truncate text-[12.5px] text-ink-faint">{hint}</p>
      </div>
    </div>
  )
}
