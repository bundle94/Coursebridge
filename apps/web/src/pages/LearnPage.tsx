import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft, ArrowRight, Captions as CaptionsIcon, Check, CheckCircle2, ChevronDown, FileText,
  ListVideo, Lock, NotebookPen, PanelLeftClose, PanelLeftOpen, Video,
} from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Progress } from '../components/ui/Progress'
import { Skeleton } from '../components/ui/Skeleton'
import { LessonPlayer } from '../components/LessonPlayer'

// pdfjs is heavy; only pull it in when a lesson actually carries a worksheet.
const PdfReader = lazy(() =>
  import('../components/PdfReader').then((m) => ({ default: m.PdfReader })),
)
import { coursesApi, enrollmentsApi } from '../api/endpoints'
import { toApiError } from '../api/client'
import { resolveMedia } from '../lib/media'
import { CoursePromo } from '../features/courses/CoursePromo'
import { LessonNotes } from '../features/learn/LessonNotes'
import { Transcript } from '../features/learn/Transcript'
import { VideoAd } from '../features/courses/VideoAd'
import { toast } from '../store/toast'
import { usePreferences } from '../store/preferences'
import { clock } from '../lib/format'
import { groupLessons } from '../lib/curriculum'
import { cn } from '../lib/cn'
import type { AdBreak, CourseDetail, EnrollmentState, Lesson } from '../lib/types'



export function LearnPage() {
  const { courseId, lessonId } = useParams<{ courseId: string; lessonId?: string }>()
  const navigate = useNavigate()

  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [state, setState] = useState<EnrollmentState | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  // Playback position, mirrored here so the transcript can mark the spoken line and a
  // new note can know what it is about. Kept out of the player's own render path.
  const [playhead, setPlayhead] = useState(0)
  // Keyed so clicking the same transcript line twice seeks both times.
  const [seekTo, setSeekTo] = useState<{ key: number; seconds: number } | null>(null)
  const seek = (seconds: number) => setSeekTo({ key: Date.now(), seconds })
  const [tab, setTab] = useState<'notes' | string>('notes')
  const [marking, setMarking] = useState(false)

  const autoplayNext = usePreferences((state) => state.preferences?.autoplayNextLesson ?? true)

  useEffect(() => {
    if (!courseId) return
    void coursesApi
      .get(courseId)
      .then((data) => {
        setCourse(data)
        setState(data.enrollment ?? null)
      })
      .catch(() => toast.error('That course could not be loaded.'))
  }, [courseId])

  // Folded-away sections in the sidebar, by id.
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const toggleSection = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })

  const groups = useMemo(
    () => groupLessons(course?.sections ?? [], course?.lessons ?? []),
    [course?.sections, course?.lessons],
  )

  const lessons = useMemo(
    () => (course?.lessons ?? []).slice().sort((a, b) => a.position - b.position),
    [course],
  )

  const lesson: Lesson | undefined = lessonId
    ? lessons.find((l) => l.id === lessonId)
    : lessons[0]

  // Land on a concrete lesson URL so refreshes and links are stable.
  useEffect(() => {
    if (!lessonId && lesson && courseId) {
      navigate(`/app/courses/${courseId}/learn/${lesson.id}`, { replace: true })
    }
  }, [lessonId, lesson, courseId, navigate])

  useEffect(() => {
    setTab('notes')
  }, [lesson?.id])

  const index = lesson ? lessons.findIndex((l) => l.id === lesson.id) : -1
  const previous = index > 0 ? lessons[index - 1] : null
  const next = index >= 0 && index < lessons.length - 1 ? lessons[index + 1] : null

  const recordProgress = useCallback(
    async (seconds: number, completed = false) => {
      if (!courseId || !lesson) return
      try {
        const updated = await enrollmentsApi.recordProgress(courseId, lesson.id, seconds, completed)
        setState(updated)

        // Keep the local lesson list in step so the sidebar ticks update immediately.
        setCourse((prev) =>
          prev
            ? {
                ...prev,
                lessons: prev.lessons.map((l) =>
                  l.id === lesson.id
                    ? {
                        ...l,
                        progress: {
                          secondsWatched: Math.max(seconds, l.progress?.secondsWatched ?? 0),
                          completed: completed || (l.progress?.completed ?? false),
                          updatedAt: new Date().toISOString(),
                        },
                      }
                    : l,
                ),
              }
            : prev,
        )
      } catch {
        // Progress is best-effort; a dropped ping is picked up by the next one.
      }
    },
    [courseId, lesson],
  )

  /**
   * The course promo for this lesson, if the server says there is one.
   *
   * Fetched once per lesson and used for both placements - before the video, and in the
   * gap before the next lesson. The same promo serves both so a student is not shown two
   * different courses a few minutes apart.
   */
  const [promo, setPromo] = useState<{ lessonId: string; value: AdBreak | null } | null>(null)
  const [preRollDone, setPreRollDone] = useState(false)
  const [interstitial, setInterstitial] = useState(false)

  useEffect(() => {
    if (!courseId || !lessonId) return
    let active = true
    void coursesApi
      .adBreak(courseId, lessonId)
      .then((value) => active && setPromo({ lessonId, value }))
      .catch(() => active && setPromo({ lessonId, value: null }))
    return () => {
      active = false
    }
  }, [courseId, lessonId])

  // Only trust a promo fetched for the lesson on screen. The explicit null check matters:
  // on /learn with no lesson in the URL both sides are undefined, and an optional-chained
  // comparison alone would call that a match and then read through a null promo.
  const adBreak = promo !== null && lessonId !== undefined && promo.lessonId === lessonId
    ? promo.value
    : null
  // A break is worth showing only if it actually carries something.
  const lessonPromo = adBreak?.advert || adBreak?.promo ? adBreak : null
  const showPreRoll = !!lessonPromo && !preRollDone

  // Autoplay runs on a visible countdown rather than jumping instantly, so someone who
  // wants to re-watch the ending, or read the worksheet, can stop it.
  const [countdown, setCountdown] = useState<number | null>(null)

  useEffect(() => {
    if (countdown === null) return

    if (countdown <= 0) {
      setCountdown(null)
      if (next) navigate(`/app/courses/${courseId}/learn/${next.id}`)
      return
    }

    const timer = setTimeout(() => setCountdown((n) => (n === null ? null : n - 1)), 1000)
    return () => clearTimeout(timer)
  }, [countdown, next, courseId, navigate])

  // A new lesson cancels any countdown left over from the last one, and starts its own
  // promo state from scratch.
  useEffect(() => {
    setCountdown(null)
    setPreRollDone(false)
    setInterstitial(false)
  }, [lessonId])

  const finishLesson = async () => {
    if (!lesson) return
    await recordProgress(lesson.durationSeconds, true)

    // A promo between lessons only makes sense when there is a next lesson to go to -
    // otherwise it is not between anything, it is just an advert at the end.
    if (lessonPromo && next) {
      setInterstitial(true)
      return
    }

    if (autoplayNext && next) setCountdown(5)
  }

  const markComplete = async () => {
    if (!lesson) return
    setMarking(true)
    try {
      await recordProgress(lesson.progress?.secondsWatched ?? lesson.durationSeconds, true)
      toast.success('Lesson marked complete.')
      if (next) navigate(`/app/courses/${courseId}/learn/${next.id}`)
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setMarking(false)
    }
  }

  if (!course) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="aspect-video w-full rounded-2xl" />
      </div>
    )
  }

  if (!course.enrollment) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <Lock className="mx-auto h-8 w-8 text-ink-faint" />
        <h1 className="mt-4 font-display text-xl font-semibold text-ink">You are not enrolled</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Enrol in {course.title} to open the lessons.
        </p>
        <Link to={`/app/courses/${course.slug}`} className="mt-6 inline-block">
          <Button>View the course</Button>
        </Link>
      </div>
    )
  }

  const pdfs = lesson?.resources.filter((r) => r.kind === 'Pdf') ?? []
  // At most one track is meaningful; a second would just hide the first.
  const captions = lesson?.resources.find((r) => r.kind === 'Captions')
  const captionsUrl = captions ? resolveMedia(captions.url) : null

  return (
    <div className="mx-auto max-w-[1400px]">
      {/* Breadcrumb bar */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Link
          to={`/app/courses/${course.slug}`}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-muted transition hover:text-teal-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {course.title}
        </Link>

        <div className="ml-auto flex items-center gap-3">
          {state && (
            <div className="hidden w-40 sm:block">
              <Progress value={state.percentComplete} showLabel />
            </div>
          )}
          <button
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label={sidebarOpen ? 'Hide lesson list' : 'Show lesson list'}
            className="rounded-lg border border-line bg-surface p-2 text-ink-muted transition hover:bg-sunken"
          >
            {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/*
        The column track itself is animated, so the player grows into the space as the
        list leaves rather than snapping once it has gone. Closed collapses the track to
        zero instead of dropping to one column: a column that still exists can be
        interpolated, and grid-template-columns cannot animate to a different track count.
      */}
      <div
        className={cn(
          'grid gap-2 lg:transition-[grid-template-columns] lg:duration-300 lg:ease-out',
          sidebarOpen
            ? 'lg:grid-cols-[1fr_380px] xl:grid-cols-[1fr_420px]'
            : 'lg:grid-cols-[1fr_0px]',
        )}
      >
        <div className="min-w-0">
          {lesson ? (
            <>
              {/* Between lessons: shown in the player's place once this one ends. */}
              {interstitial && lessonPromo ? (
                lessonPromo.advert ? (
                  <VideoAd
                    advert={lessonPromo.advert}
                    label="Between lessons"
                    doneLabel={next ? 'Continue' : 'Close'}
                    onDone={() => {
                      setInterstitial(false)
                      if (next) navigate(`/app/courses/${courseId}/learn/${next.id}`)
                    }}
                  />
                ) : (
                  <CoursePromo
                    promo={lessonPromo.promo!}
                    label="Up next"
                    doneLabel={next ? `Continue to ${next.title}` : 'Continue'}
                    onDone={() => {
                      setInterstitial(false)
                      if (next) navigate(`/app/courses/${courseId}/learn/${next.id}`)
                    }}
                  />
                )
              ) : showPreRoll && lesson.videoUrl ? (
                /* Before the lesson. Only where there is a video to delay - a text
                   lesson has nothing to roll in front of. */
                lessonPromo!.advert ? (
                  <VideoAd
                    advert={lessonPromo!.advert!}
                    label="Before this lesson"
                    doneLabel="Skip ad"
                    onDone={() => setPreRollDone(true)}
                  />
                ) : (
                  <CoursePromo
                    promo={lessonPromo!.promo!}
                    label="Before this lesson"
                    doneLabel="Skip to the lesson"
                    onDone={() => setPreRollDone(true)}
                  />
                )
              ) : lesson.videoUrl ? (
                <LessonPlayer
                  key={lesson.id}
                  src={resolveMedia(lesson.videoUrl)}
                  startAt={lesson.progress?.secondsWatched ?? 0}
                  captionsUrl={captionsUrl}
                  seekTo={seekTo}
                  onTime={setPlayhead}
                  onProgress={(seconds) => void recordProgress(seconds)}
                  onEnded={() => void finishLesson()}
                />
              ) : null}

              {countdown !== null && next && (
                <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3">
                  <ArrowRight className="h-4 w-4 shrink-0 text-teal-700" />
                  <p className="min-w-0 flex-1 text-[13.5px] text-teal-900">
                    Next up: <span className="font-medium">{next.title}</span>, in {countdown}s
                  </p>
                  <Button size="sm" variant="ghost" onClick={() => setCountdown(null)}>
                    Stay here
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setCountdown(null)
                      navigate(`/app/courses/${courseId}/learn/${next.id}`)
                    }}
                  >
                    Go now
                  </Button>
                </div>
              )}

              {!lesson.videoUrl && (
                <div className="flex aspect-video items-center justify-center rounded-2xl border border-dashed border-line bg-surface">
                  <div className="text-center">
                    <Video className="mx-auto h-7 w-7 text-ink-faint" />
                    <p className="mt-2 text-sm text-ink-muted">This lesson has no video yet.</p>
                  </div>
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-teal-700">
                    Lesson {lesson.position} of {lessons.length}
                  </p>
                  <h1 className="mt-1.5 font-display text-[24px] font-semibold leading-tight tracking-tight text-ink">
                    {lesson.title}
                  </h1>
                </div>

                <Button
                  variant={lesson.progress?.completed ? 'secondary' : 'primary'}
                  loading={marking}
                  onClick={markComplete}
                  disabled={lesson.progress?.completed}
                  icon={lesson.progress?.completed ? <CheckCircle2 className="h-4 w-4" /> : undefined}
                >
                  {lesson.progress?.completed ? 'Completed' : 'Mark complete'}
                </Button>
              </div>

              {/* Tabs: the creator's notes, the reader's own, the transcript, any PDFs */}
              <div className="mt-6 flex flex-wrap gap-1 border-b border-line">
                <TabButton active={tab === 'notes'} onClick={() => setTab('notes')} icon={<FileText className="h-4 w-4" />}>
                  Notes
                </TabButton>
                <TabButton
                  active={tab === 'my-notes'}
                  onClick={() => setTab('my-notes')}
                  icon={<NotebookPen className="h-4 w-4" />}
                >
                  My notes
                </TabButton>
                {captionsUrl && (
                  <TabButton
                    active={tab === 'transcript'}
                    onClick={() => setTab('transcript')}
                    icon={<CaptionsIcon className="h-4 w-4" />}
                  >
                    Transcript
                  </TabButton>
                )}
                {pdfs.map((pdf) => (
                  <TabButton
                    key={pdf.id}
                    active={tab === pdf.id}
                    onClick={() => setTab(pdf.id)}
                    icon={<FileText className="h-4 w-4" />}
                  >
                    {pdf.title}
                  </TabButton>
                ))}
              </div>

              <div className="py-6">
                {tab === 'notes' ? (
                  lesson.description ? (
                    <div className="prose prose-sm max-w-none whitespace-pre-line text-[15px] leading-relaxed text-ink-muted">
                      {lesson.description}
                    </div>
                  ) : (
                    <p className="text-[15px] text-ink-faint">No notes for this lesson.</p>
                  )
                ) : tab === 'my-notes' ? (
                  <LessonNotes lessonId={lesson.id} currentTime={playhead} onSeek={seek} />
                ) : tab === 'transcript' && captionsUrl ? (
                  <Transcript captionsUrl={captionsUrl} currentTime={playhead} onSeek={seek} />
                ) : (
                  (() => {
                    const pdf = pdfs.find((p) => p.id === tab)
                    return pdf ? (
                      <Suspense
                        fallback={
                          <Skeleton className="h-[420px] w-full rounded-2xl" />
                        }
                      >
                        <PdfReader url={resolveMedia(pdf.url)} title={pdf.title} />
                      </Suspense>
                    ) : null
                  })()
                )}
              </div>

              {/* Prev / next */}
              <div className="flex items-center justify-between gap-3 border-t border-line pt-5">
                {previous ? (
                  <Link to={`/app/courses/${courseId}/learn/${previous.id}`}>
                    <Button variant="secondary" icon={<ArrowLeft className="h-4 w-4" />}>
                      <span className="max-w-[160px] truncate">{previous.title}</span>
                    </Button>
                  </Link>
                ) : (
                  <span />
                )}

                {next ? (
                  <Link to={`/app/courses/${courseId}/learn/${next.id}`}>
                    <Button>
                      <span className="max-w-[160px] truncate">{next.title}</span>
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                ) : (
                  <Link to={`/app/courses/${course.slug}`}>
                    <Button variant="accent">Finish course</Button>
                  </Link>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-ink-muted">This course has no lessons yet.</p>
          )}
        </div>

        {/* Lesson list */}
        {/* Always mounted: unmounting it would leave nothing to animate out. */}
        <aside
          aria-hidden={!sidebarOpen}
          className={cn(
            'min-w-0 overflow-hidden transition-opacity duration-200 lg:sticky lg:top-24 lg:self-start',
            sidebarOpen
              ? 'opacity-100'
              // Below lg there is no second column to shrink, so it simply goes.
              : 'hidden opacity-0 lg:block lg:pointer-events-none',
          )}
        >
          {/*
            Fixed to the open width so the panel is clipped by the shrinking track
            rather than reflowing into it - without this the lesson titles re-wrap on
            every frame of the animation.
          */}
          <div className="card overflow-hidden lg:w-[380px] xl:w-[420px]">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              <ListVideo className="h-4 w-4 text-teal-600" />
              <h2 className="font-display text-[14px] font-semibold text-ink">Course content</h2>
              <span className="ml-auto text-[12px] text-ink-faint">
                {state?.lessonsCompleted ?? 0}/{lessons.length}
              </span>
            </div>

            {/* The scroll lives on the whole list, not per section, so a long
                curriculum still reads as one column and the sticky headings mark
                where you are in it. */}
            <div className="max-h-[60vh] overflow-y-auto scrollbar-slim">
              {groups.map(({ section, lessons: items }) => {
                const key = section?.id ?? 'ungrouped'
                const headed = Boolean(section) || groups.length > 1
                // The section holding the lesson on screen stays open whatever the
                // reader folded away - collapsing the list out from under the thing
                // you are watching would lose your place in it.
                const holdsCurrent = items.some((l) => l.id === lesson?.id)
                const open = !headed || holdsCurrent || !collapsed.has(key)

                return (
                <div key={key}>
                  {headed && (
                    <button
                      type="button"
                      onClick={() => toggleSection(key)}
                      aria-expanded={open}
                      className="sticky top-0 z-10 flex w-full items-center gap-2 border-b border-line
                                 bg-sunken/95 px-4 py-2 text-left text-[12px] font-semibold text-ink-muted
                                 backdrop-blur transition hover:bg-sunken"
                    >
                      <ChevronDown
                        aria-hidden
                        className={cn(
                          'h-3.5 w-3.5 shrink-0 transition-transform duration-150',
                          !open && '-rotate-90',
                        )}
                      />
                      <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink">
                        {section ? section.title : 'More lessons'}
                      </span>
                      <span className="shrink-0 font-normal tabular-nums text-ink-faint">
                        {items.filter((l) => l.progress?.completed).length}/{items.length}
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
                  <ol>
                    {items.map((item) => {
                      const active = item.id === lesson?.id
                      const done = item.progress?.completed
                      return (
                        <li key={item.id}>
                          <Link
                            to={`/app/courses/${courseId}/learn/${item.id}`}
                            className={cn(
                              'flex items-start gap-3 border-b border-line px-4 py-3 transition last:border-0',
                              active ? 'bg-teal-50' : 'hover:bg-sunken/60',
                            )}
                          >
                            <span
                              className={cn(
                                'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                                done
                                  ? 'bg-teal-600 text-white'
                                  : active
                                    ? 'bg-teal-600/15 text-teal-700 ring-2 ring-teal-600'
                                    : 'bg-sunken text-ink-faint',
                              )}
                            >
                              {done ? <Check className="h-3 w-3" strokeWidth={3} /> : item.position}
                            </span>

                            <span className="min-w-0 flex-1">
                              <span
                                className={cn(
                                  'block text-[13.5px] leading-snug',
                                  active ? 'font-semibold text-teal-900' : 'font-medium text-ink',
                                )}
                              >
                                {item.title}
                              </span>
                              <span className="mt-0.5 flex items-center gap-2 text-[12px] text-ink-faint">
                                {clock(item.durationSeconds)}
                                {item.resources.some((r) => r.kind === 'Pdf') && (
                                  <FileText className="h-3 w-3" aria-label="Includes a PDF" />
                                )}
                              </span>
                            </span>
                          </Link>
                        </li>
                      )
                    })}
                  </ol>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
                )
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}

function TabButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'inline-flex max-w-[220px] items-center gap-2 border-b-2 px-3.5 py-2.5 text-[13.5px] font-medium transition',
        active
          ? 'border-teal-600 text-teal-700'
          : 'border-transparent text-ink-muted hover:border-line hover:text-ink',
      )}
    >
      {icon}
      <span className="truncate">{children}</span>
    </button>
  )
}
