import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight, Check, ChevronDown, CircleAlert, Clock, FileText, Lock, MessagesSquare, PlayCircle,
} from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Avatar } from '../components/ui/Avatar'
import { ProgressRing } from '../components/ui/ProgressRing'
import { Badge } from '../components/ui/Badge'
import { RichText } from '../components/ui/RichText'
import { StarRating } from '../components/ui/StarRating'
import { CourseReviews } from '../features/courses/CourseReviews'
import { RecommendedCourses } from '../features/courses/RecommendedCourses'
import { EnrolModal } from '../features/courses/EnrolModal'
import { ReportButton } from '../features/reports/ReportButton'
import { LessonVideoModal } from '../components/LessonVideoModal'
import { Skeleton } from '../components/ui/Skeleton'
import { chatApi, coursesApi, paymentsApi } from '../api/endpoints'
import { toApiError } from '../api/client'
import { toast } from '../store/toast'
import { useAuth } from '../store/auth'
import { clock, duration, money } from '../lib/format'
import { groupLessons, groupSeconds } from '../lib/curriculum'
import { cn } from '../lib/cn'
import type { CourseDetail, Lesson, RatingSummary } from '../lib/types'

export function CourseDetailPage() {
  const { idOrSlug } = useParams<{ idOrSlug: string }>()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { user, can } = useAuth()

  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [rating, setRating] = useState<RatingSummary | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [enrolling, setEnrolling] = useState(false)
  const [orderOpen, setOrderOpen] = useState(false)
  // Set while waiting for Stripe's webhook to land after a successful payment.
  const [settling, setSettling] = useState(false)
  const [previewing, setPreviewing] = useState<Lesson | null>(null)

  // Ids of the sections opened. Expanded rather than collapsed state, so a sectioned
  // course arrives folded: twenty-five rows push the reviews and everything below them
  // off the page, and the headings are the summary somebody skimming actually wants.
  // A course with no sections has no heading to click and is never folded - see `headed`.
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const toggleSection = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })

  useEffect(() => {
    if (!idOrSlug) return
    setCourse(null)
    void coursesApi
      .get(idOrSlug)
      .then((data) => {
        setCourse(data)
        setRating(data.rating)
      })
      .catch(() => setNotFound(true))
  }, [idOrSlug])

  /**
   * Coming back from Stripe.
   *
   * The payment is confirmed by their webhook, which may land a second or two after the
   * browser does - so a success redirect is a cue to wait and re-check, never proof on
   * its own. Polling a few times covers the gap without ever writing an enrolment the
   * browser merely believes in.
   */
  /**
   * Read once, on the first render, and deliberately not from `params` inside the effect.
   *
   * Clearing the query below changes `params`. While this effect depended on it, that
   * change tore the effect down mid-poll and set `cancelled` - and since every branch
   * that clears `settling` sits behind a cancellation check, the button stayed on
   * "Confirming payment..." for ever, after a payment that had actually succeeded.
   */
  const [checkoutReturn] = useState(() => params.get('checkout'))

  useEffect(() => {
    if (!checkoutReturn || !idOrSlug) return

    // Taken out of the URL immediately, so a refresh or a shared link cannot replay it.
    setParams({}, { replace: true })

    if (checkoutReturn === 'cancelled') {
      toast.info('Checkout cancelled. Nothing was charged.')
      return
    }
    if (checkoutReturn !== 'success') return

    let attempts = 0
    let cancelled = false

    const poll = async () => {
      // Flagged inside the async body rather than in the effect itself, so the first
      // render after the redirect is not a second synchronous pass.
      if (attempts === 0) setSettling(true)
      attempts++
      try {
        const fresh = await coursesApi.get(idOrSlug)
        if (cancelled) return

        if (fresh.enrollment) {
          setCourse(fresh)
          setSettling(false)
          toast.success('Payment received. You are enrolled.')
          return
        }
      } catch {
        // A failed poll is not a failed payment; the next one may well succeed.
      }

      if (cancelled) return
      if (attempts >= 8) {
        setSettling(false)
        toast.info('Payment received. Your enrolment will appear here shortly.')
        return
      }
      window.setTimeout(() => void poll(), 1500)
    }

    void poll()
    return () => {
      cancelled = true
    }
    // setParams is intentionally absent: react-router gives a fresh one on every location
    // change, so depending on it would reintroduce the teardown this fix exists to stop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutReturn, idOrSlug])

  // Memoised so it does not retrigger the reviews fetch on every parent render.
  const handleSummaryChange = useCallback((summary: RatingSummary) => setRating(summary), [])

  /**
   * Everything goes through checkout, including the free cases - the server decides
   * whether money is owed, so the browser never has to guess which path applies.
   */
  const enroll = async (discountCode: string | null = null) => {
    if (!course) return
    setEnrolling(true)
    try {
      const session = await paymentsApi.checkout(course.id, discountCode ?? undefined)

      if (session.url) {
        // Leaving the app for Stripe. The enrolment is created by their webhook, not by
        // the browser coming back, so nothing is written here.
        window.location.assign(session.url)
        return
      }

      toast.success(`You are enrolled in ${course.title}.`)
      navigate(
        session.nextLessonId
          ? `/app/courses/${course.id}/learn/${session.nextLessonId}`
          : `/app/courses/${course.id}/learn`,
      )
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setEnrolling(false)
    }
  }

  const openCourseChannel = async () => {
    if (!course) return
    try {
      const thread = await chatApi.openCourseGroup(course.id)
      navigate(`/app/chat/${thread.id}`)
    } catch (err) {
      toast.error(toApiError(err).message)
    }
  }

  const messageCreator = async () => {
    if (!course) return
    try {
      const thread = await chatApi.openThread(course.id)
      navigate(`/app/chat/${thread.id}`)
    } catch (err) {
      toast.error(toApiError(err).message)
    }
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-lg py-20 text-center">
        <CircleAlert className="mx-auto h-8 w-8 text-ink-faint" />
        <h1 className="mt-4 font-display text-xl font-semibold text-ink">Course not found</h1>
        <p className="mt-1.5 text-sm text-ink-muted">It may have been unpublished or removed.</p>
        <Link to="/app/browse" className="mt-6 inline-block">
          <Button>Back to the catalogue</Button>
        </Link>
      </div>
    )
  }

  if (!course) {
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    )
  }

  const enrolled = !!course.enrollment
  const isOwner = user?.id === course.creator.id
  const totalSeconds = course.lessons.reduce((acc, l) => acc + l.durationSeconds, 0)
  const groups = groupLessons(course.sections ?? [], course.lessons)

  const canMessage = enrolled && !isOwner && can('ChatWithEnrolledCreator')
  // Enrolment is a student capability. A creator holds neither permission, so the hero
  // offers them nothing to press.
  const canEnrol = course.isFree ? can('EnrollInFreeCourse') : can('EnrollInPaidCourse')
  // The creator can close their inbox. Say so rather than offering a button that fails.
  const inboxClosed = canMessage && !course.creator.availableForMessages

  return (
    <div className="mx-auto max-w-6xl">
      {/* Hero */}
      <div className="relative mb-3 overflow-hidden rounded-3xl bg-gradient-to-br from-teal-700 to-stage-800 p-7 text-white sm:p-10">
        <div className="grain absolute inset-0 opacity-20" aria-hidden />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="amber">{course.category}</Badge>
            {course.isFree ? (
              <Badge tone="success">Free</Badge>
            ) : (
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide">
                {money(course.price, course.currency)}
              </span>
            )}
            {!course.isPublished && <Badge tone="neutral">Draft</Badge>}
          </div>

          <h1 className="mt-4 max-w-2xl font-display text-[30px] font-semibold leading-tight tracking-tight sm:text-[38px]">
            {course.title}
          </h1>

          {course.summary && (
            <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-teal-50/85">
              {course.summary}
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-5 text-[13.5px] text-teal-100/80">
            <span className="inline-flex items-center gap-1.5">
              <PlayCircle className="h-4 w-4" />
              {course.lessons.length} lessons
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4" />
              {duration(totalSeconds)}
            </span>
            {/* Faces rather than an icon: who is here reads better than a glyph meaning
                "people". Stacked the same way the live class lobby does it. */}
            <span className="inline-flex items-center gap-2">
              {course.enrolledPreview.length > 0 && (
                <span className="flex -space-x-2">
                  {course.enrolledPreview.slice(0, 5).map((student) => (
                    <Avatar
                      key={student.userId}
                      name={student.fullName}
                      src={student.avatarUrl}
                      size="sm"
                      ring
                    />
                  ))}
                </span>
              )}
              <span>
                {course.enrollmentCount > 5 && '+'}
                {course.enrollmentCount} Enrolled
              </span>
            </span>
            {rating && rating.count > 0 && (
              <a href="#reviews" className="inline-flex items-center gap-1.5 transition hover:text-white">
                <StarRating value={rating.average ?? 0} size="sm" />
                <span className="font-semibold text-white">{(rating.average ?? 0).toFixed(1)}</span>
                {/*<span>({rating.count})</span>*/}
              </a>
            )}
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            {isOwner ? (
              <Link to={`/app/studio/courses/${course.id}`}>
                <Button variant="accent" size="lg">Edit this course</Button>
              </Link>
            ) : enrolled ? (
              <Link
                to={
                  course.enrollment?.nextLessonId
                    ? `/app/courses/${course.id}/learn/${course.enrollment.nextLessonId}`
                    : `/app/courses/${course.id}/learn`
                }
              >
                <Button variant="accent" size="lg">
                  {course.enrollment!.percentComplete > 0 ? 'Resume course' : 'Start course'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            ) : canEnrol ? (
              <Button
                variant="accent"
                size="lg"
                loading={enrolling || settling}
                // A free course has no price to review and no code to apply, so it keeps
                // the one-click path rather than gaining a dialog that says nothing.
                onClick={() => (course.isFree ? void enroll() : setOrderOpen(true))}
              >
                {settling
                  ? 'Confirming payment…'
                  : course.isFree
                    ? 'Enrol for free'
                    : `Enrol for ${money(course.price, course.currency)}`}
              </Button>
            ) : (
              // No button rather than a disabled one: a creator account cannot enrol at
              // all, and a greyed-out button invites them to work out what would unlock
              // it. Saying so plainly is shorter than letting them guess.
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[14px] leading-relaxed text-amber-900">
                Use a student account to take this course.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Stepped the same way as the overview's rail, so the two pages line up and a
          narrow laptop never ends up with a rail wider than the content beside it. */}
      <div className="grid gap-2 lg:grid-cols-[1fr_340px] xl:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-3">
          <section>
            <h2 className="mb-3 font-display text-[19px] font-semibold tracking-tight text-ink">
              About this course
            </h2>
            <RichText html={course.description} />

            {/* Quiet, and only for other people's courses - reporting your own is noise. */}
            {!isOwner && (
              <div className="mt-4">
                <ReportButton target="Course" targetId={course.id} label={course.title} />
              </div>
            )}
          </section>

          {course.prerequisites.length > 0 && (
            <section>
              <h2 className="mb-3 font-display text-[19px] font-semibold tracking-tight text-ink">
                Before you start
              </h2>
              <ul className="space-y-2">
                {course.prerequisites.map((item, index) => (
                  <li
                    key={`${item.courseId ?? item.text}-${index}`}
                    className="flex items-start gap-2.5 text-[15px] text-ink-muted"
                  >
                    <span className="mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                      <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
                    </span>

                    {/* A slug only comes back when the linked course is still live, so a
                        prerequisite can never render as a link into nothing. */}
                    {item.slug ? (
                      <Link
                        to={`/app/courses/${item.slug}`}
                        className="inline-flex items-center gap-1.5 font-medium text-teal-700 underline-offset-4 hover:underline"
                      >
                        {item.text}
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      </Link>
                    ) : (
                      item.text
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <div className="mb-3 flex items-end justify-between">
              <h2 className="font-display text-[19px] font-semibold tracking-tight text-ink">
                Lessons
              </h2>
              <span className="text-[13px] text-ink-faint">
                {course.lessons.length} lessons · {duration(totalSeconds)}
              </span>
            </div>

            {/* Grouped when the course uses sections, a plain list when it does not -
                groupLessons returns one unnamed group in that case, so there is no second
                layout to keep in step. Numbering is the lesson's own position, which the
                server keeps as 1..n across the whole course, so a student reading
                "lesson 14" sees the same figure wherever they are. */}
            <div className="overflow-hidden rounded-2xl border border-line bg-surface">
              {groups.map(({ section, lessons }) => {
                const key = section?.id ?? 'ungrouped'
                // An unheaded group is a course with no sections at all: there is no
                // heading to click, so it must never be collapsed.
                const headed = Boolean(section) || groups.length > 1
                const open = !headed || expanded.has(key)

                return (
                <div key={key}>
                  {headed && (
                    <button
                      type="button"
                      onClick={() => toggleSection(key)}
                      aria-expanded={open}
                      className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1
                                 border-b border-line bg-sunken/60 px-5 py-3 text-left transition
                                 hover:bg-sunken"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <ChevronDown
                          aria-hidden
                          className={cn(
                            'h-4 w-4 shrink-0 text-ink-faint transition-transform duration-150',
                            !open && '-rotate-90',
                          )}
                        />
                        <span className="truncate text-[14px] font-semibold text-ink">
                          {section ? section.title : 'More lessons'}
                        </span>
                      </span>
                      <span className="text-[12.5px] text-ink-faint">
                        {lessons.length} {lessons.length === 1 ? 'lesson' : 'lessons'}
                        {lessons.length > 0 && ` · ${duration(groupSeconds(lessons))}`}
                      </span>
                    </button>
                  )}

                  <AnimatePresence initial={false}>
                    {open && (
                      <motion.div
                        key="body"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                  {lessons.length === 0 ? (
                    <p className="px-5 py-4 text-[13px] text-ink-faint">Nothing here yet.</p>
                  ) : (
                  <ol>
                    {lessons.map((lesson) => {
                      const locked = !enrolled && !isOwner && !lesson.isPreview
                      const done = lesson.progress?.completed

                      // A free preview for someone not enrolled plays here. Sending them to the
                      // learn page would land them on "You are not enrolled", which is exactly
                      // what a preview is supposed to let them skip.
                      const previewOnly = !enrolled && !isOwner && lesson.isPreview

                      const row = (
                        <div
                          className={cn(
                            'flex items-center gap-4 px-5 py-4 transition',
                            !locked && 'hover:bg-teal-50/40',
                          )}
                        >
                          <span
                            className={cn(
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold',
                              done
                                ? 'bg-teal-600 text-white'
                                : locked
                                  ? 'bg-sunken text-ink-faint'
                                  : 'bg-teal-100 text-teal-700',
                            )}
                          >
                            {done ? <Check className="h-4 w-4" /> : locked ? <Lock className="h-3.5 w-3.5" /> : lesson.position}
                          </span>

                          <div className="min-w-0 flex-1">
                            <p className={cn('text-[15px] font-medium', locked ? 'text-ink-faint' : 'text-ink')}>
                              {lesson.title}
                              {lesson.isPreview && !enrolled && (
                                <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                                  Preview
                                </span>
                              )}
                            </p>
                            {lesson.description && (
                              <p className="mt-0.5 line-clamp-1 text-[13px] text-ink-faint">
                                {lesson.description}
                              </p>
                            )}
                          </div>

                          {lesson.resources.some((r) => r.kind === 'Pdf') && (
                            <FileText className="h-4 w-4 shrink-0 text-ink-faint" aria-label="Includes a PDF" />
                          )}
                          <span className="shrink-0 text-[13px] tabular-nums text-ink-faint">
                            {clock(lesson.durationSeconds)}
                          </span>
                        </div>
                      )

                      return (
                        <li key={lesson.id} className="border-b border-line last:border-0">
                          {locked ? (
                            row
                          ) : previewOnly ? (
                            <button
                              type="button"
                              onClick={() => setPreviewing(lesson)}
                              className="block w-full text-left"
                            >
                              {row}
                            </button>
                          ) : (
                            <Link to={`/app/courses/${course.id}/learn/${lesson.id}`} className="block">
                              {row}
                            </Link>
                          )}
                        </li>
                      )
                    })}
                  </ol>
                  )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
                )
              })}
            </div>
          </section>

          <CourseReviews
            courseId={course.id}
            initialSummary={course.rating}
            isEnrolled={enrolled}
            isOwner={isOwner}
            onSummaryChange={handleSummaryChange}
          />
        </div>

        <aside className="space-y-2">
          <div className="card p-5">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
              Created by
            </p>
            <div className="flex items-center gap-3">
              <Avatar name={course.creator.fullName} src={course.creator.avatarUrl} size="lg" />
              <div className="min-w-0">
                <p className="font-display text-[15px] font-semibold text-ink">
                  {course.creator.fullName}
                </p>
                {course.creator.headline && (
                  <p className="mt-0.5 text-[13px] leading-snug text-ink-muted">
                    {course.creator.headline}
                  </p>
                )}
              </div>
            </div>

            {/*
              Messaging sits with the person it reaches, rather than competing with the
              enrol button in the header. The two ways in share a row and split it evenly;
              whichever is on its own simply takes the full width.
            */}
            {((canMessage && !inboxClosed) || enrolled || isOwner) && (
              <div className="mt-4 flex flex-wrap gap-2">
                {canMessage && !inboxClosed && (
                  <Button
                    variant="secondary"
                    className="min-w-0 flex-1"
                    onClick={messageCreator}
                  >
                    <span className="truncate">
                      Message {course.creator.fullName.split(' ')[0]}
                    </span>
                  </Button>
                )}

                {/* The whole class in one place. Enrolment is the membership, so there is
                    nothing to join - it is simply there once you are on the course. */}
                {(enrolled || isOwner) && (
                  <Button
                    variant="secondary"
                    // No icon: sharing the row with "Message <name>" leaves about 165px,
                    // and the glyph was the difference between the label fitting and
                    // reading "Course chan...".
                    className="min-w-0 flex-1"
                    onClick={openCourseChannel}
                  >
                    <span className="truncate">Course channel</span>
                  </Button>
                )}
              </div>
            )}

            {inboxClosed && (
              <p className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-sunken/60 px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-muted">
                <MessagesSquare className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {course.creator.fullName.split(' ')[0]} is not taking direct messages.
              </p>
            )}

            {enrolled && !isOwner && !can('ChatWithEnrolledCreator') && (
              <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50/70 p-3.5">
                <p className="text-[13px] leading-relaxed text-teal-900">
                  Want to ask a question directly?{' '}
                  <Link to="/billing" className="font-semibold underline underline-offset-2">
                    Pro
                  </Link>{' '}
                  opens a chat with {course.creator.fullName.split(' ')[0]}.
                </p>
              </div>
            )}
          </div>

          {enrolled && course.enrollment && (
            <div className="card p-5">
              <h3 className="mb-4 font-display text-[15px] font-semibold text-ink">Your progress</h3>

              <div className="flex items-center gap-4">
                <ProgressRing value={course.enrollment.percentComplete} />

                <div className="min-w-0">
                  <p className="text-[14.5px] font-semibold text-ink">
                    {course.enrollment.lessonsCompleted} of {course.enrollment.lessonTotal} complete
                  </p>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-ink-muted">
                    {course.enrollment.completedAt
                      ? 'You finished this course.'
                      : 'Finish course to get certificate.'}
                  </p>
                </div>
              </div>

              {course.enrollment.completedAt && (
                <Badge tone="success" className="mt-4">Course complete</Badge>
              )}
            </div>
          )}

          {/* Under the progress, where someone is already thinking about what comes next. */}
          <RecommendedCourses idOrSlug={course.slug} />
        </aside>
      </div>

      {course && !course.isFree && (
        <EnrolModal
          courseId={course.id}
          open={orderOpen}
          onClose={() => setOrderOpen(false)}
          onEnrolled={async (code) => {
            setOrderOpen(false)
            await enroll(code)
          }}
        />
      )}

      <LessonVideoModal lesson={previewing} onClose={() => setPreviewing(null)} />
    </div>
  )
}
