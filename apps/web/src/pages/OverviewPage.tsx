import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import {
  ArrowRight, BookOpen, CalendarCheck, GraduationCap, TrendingUp,
} from 'lucide-react'
import { PageHeader } from '../components/AppShell'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { Skeleton } from '../components/ui/Skeleton'
import { StatTile } from '../components/ui/StatTile'
import { enrollmentsApi } from '../api/endpoints'
import { useAuth } from '../store/auth'
import { AdminPage } from './AdminPage'
import { CourseTopics } from '../features/learn/CourseTopics'
import { ClassCalendar } from '../features/live/ClassCalendar'
import { NewForYou } from '../features/courses/NewForYou'
import { WatchTrend } from '../features/learn/WatchTrend'
import { duration, watchTime } from '../lib/format'
import { cn } from '../lib/cn'
import { useChartEntrance } from '../hooks/useChartEntrance'
import type { EnrolledCourse, LearningStats } from '../lib/types'

export function OverviewPage() {
  const { user } = useAuth()
  // An administrator lands in the admin console. This page is built around your own
  // enrolments, and an administrator has none by design - it rendered for them as two
  // empty states and a button they should not press.
  const isAdmin = user?.role === 'Admin'
  // So does a creator, for the same reason: a creator account cannot enrol, so every
  // figure here would read zero for them forever. Their overview is the one built from
  // what they teach.
  const isCreator = user?.role === 'Creator'
  const [enrolled, setEnrolled] = useState<EnrolledCourse[] | null>(null)
  // The same figure My learning shows, so the two pages cannot disagree about it.
  const [stats, setStats] = useState<LearningStats | null>(null)

  useEffect(() => {
    // An admin and a creator render a different page below; none of this is on it.
    if (isAdmin || isCreator) return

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
  }, [isAdmin, isCreator])

  if (!user) return null
  if (isAdmin) return <AdminPage />
  if (isCreator) return <Navigate to="/app/studio/analytics" replace />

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
        <section className="mb-3 overflow-hidden rounded-3xl border border-teal-200 bg-gradient-to-br from-teal-700 to-teal-800 text-white shadow-card">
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
      <section className="mb-3 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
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
      <div className="grid gap-2 lg:grid-cols-[1fr_340px] xl:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-3">
          {/*
            Rendered before the first enrolment too, not only after. The card handles an
            empty range itself - "Nothing watched in this period yet" inside a real chart
            frame - and showing it from day one means the dashboard keeps the shape it
            will always have, rather than assembling itself as data arrives.
          */}
          {loading ? <CardSkeleton bodyHeight="h-[260px]" /> : <WatchTrend />}

          <NewForYou />

        </div>

        {/* Rail */}
        <aside className="space-y-2">
          {loading ? <CardSkeleton bodyHeight="h-[180px]" /> : <CourseTopics enrolled={enrolled} />}

          <ClassCalendar />


          {/*{!can('ChatWithEnrolledCreator') && !can('ChatWithEnrolledStudents') && (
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
          )}*/}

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
      className="mb-3 overflow-hidden rounded-3xl border border-teal-200 bg-gradient-to-br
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


