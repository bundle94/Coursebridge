import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, Captions as CaptionsIcon, ChevronDown, ChevronUp, EyeOff, FileText,
  GripVertical,
  Plus, Send, Trash2, Upload,
  Video as VideoIcon, X,
} from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Input, Textarea } from '../components/ui/Field'
import { RichTextEditor } from '../components/ui/RichTextEditor'
import { Switch } from '../components/ui/Switch'
import { Select } from '../components/ui/Select'
import { Badge } from '../components/ui/Badge'
import { ReviewStatusBadge } from '../components/ui/ReviewStatusBadge'
import { ReviewFeedback } from '../features/courses/ReviewFeedback'
import { PrerequisiteEditor } from '../features/courses/PrerequisiteEditor'
import { Drawer } from '../components/ui/Drawer'
import { Modal } from '../components/ui/Modal'
import { Skeleton } from '../components/ui/Skeleton'
import { Stepper, type Step } from '../components/ui/Stepper'
import { AnimatePresence, motion } from 'framer-motion'
import { coursesApi, uploadsApi } from '../api/endpoints'
import { toApiError } from '../api/client'
import { resolveMedia } from '../lib/media'
import { toast } from '../store/toast'
import { ConfirmDialog, useConfirm } from '../components/ui/ConfirmDialog'
import { bytes, clock } from '../lib/format'
import { cn } from '../lib/cn'
import { groupLessons, groupSeconds } from '../lib/curriculum'
import type {
  CourseDetail, CourseSection, Lesson, LessonResource, PricingTerms, Prerequisite,
} from '../lib/types'


export function CourseEditorPage() {
  const { courseId } = useParams<{ courseId?: string }>()
  const navigate = useNavigate()
  const { ask, dialogProps } = useConfirm()
  const isNew = !courseId

  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [loading, setLoading] = useState(!isNew)
  const [saving, setSaving] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('General')
  const [prerequisites, setPrerequisites] = useState<Prerequisite[]>([])
  const [isFree, setIsFree] = useState(true)
  const [price, setPrice] = useState(0)
  const [isPublished, setIsPublished] = useState(false)
  const [pricingTerms, setPricingTerms] = useState<PricingTerms | null>(null)
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null)
  // Admin-defined, so a creator sees whatever categories the platform currently offers.
  const [categories, setCategories] = useState<string[]>([])

  // `sectionId` carries the "Add lesson" button's own section into a new lesson, so
  // adding under a heading files it there without the creator picking it again.
  const [lessonModal, setLessonModal] = useState<{
    open: boolean
    lesson: Lesson | null
    sectionId: string | null
  }>({ open: false, lesson: null, sectionId: null })

  const [sectionBusy, setSectionBusy] = useState(false)

  // Folded-away sections, by id. Collapsed rather than expanded state, so the editor
  // opens showing everything and folding is the deliberate act.
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const toggleSection = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const [sectionDialog, setSectionDialog] = useState<{
    open: boolean
    /** Null is "add a new one"; a section is "rename this one". */
    section: CourseSection | null
  }>({ open: false, section: null })

  const [step, setStep] = useState(0)

  // Which way the stages slide. Derived from the move rather than from the indices after
  // the fact, so jumping straight from step 1 to step 4 on the rail still reads as going
  // forward. Every change of stage goes through goToStep.
  const [direction, setDirection] = useState(1)
  const goToStep = (next: number) => {
    setDirection(next >= step ? 1 : -1)
    setStep(next)
  }

  useEffect(() => {
    void coursesApi
      .availableCategories()
      .then(setCategories)
      .catch(() => setCategories([]))
  }, [])

  useEffect(() => {
    if (isNew) return
    void coursesApi
      .get(courseId!)
      .then((data) => {
        setCourse(data)
        setTitle(data.title)
        setSummary(data.summary ?? '')
        setDescription(data.description)
        setCategory(data.category)
        setPrerequisites(data.prerequisites)
        setIsFree(data.isFree)
        setPrice(data.price)
        setIsPublished(data.isPublished)
        setThumbnailUrl(data.thumbnailUrl ?? null)
      })
      .catch(() => toast.error('That course could not be loaded.'))
      .finally(() => setLoading(false))
  }, [courseId, isNew])

  // The rate is an admin setting and can change, so it is read rather than hard-coded.
  useEffect(() => {
    void coursesApi.pricingTerms().then(setPricingTerms).catch(() => setPricingTerms(null))
  }, [])

  const reload = async () => {
    if (!courseId) return
    const fresh = await coursesApi.get(courseId)
    setCourse(fresh)
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)

    const body = {
      title: title.trim(),
      description: description.trim(),
      summary: summary.trim() || undefined,
      category,
      thumbnailUrl,
      prerequisites: prerequisites.map((p) => ({ text: p.text, courseId: p.courseId ?? null })),
      isFree,
      price: isFree ? 0 : price,
      currency: 'EUR',
      isPublished,
    }

    try {
      if (isNew) {
        const created = await coursesApi.create(body)
        toast.success('Course created. Add some lessons next.')
        navigate(`/app/studio/courses/${created.id}`, { replace: true })
      } else {
        await coursesApi.update(courseId!, body)
        toast.success('Changes saved.')
        await reload()
      }
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  const submitForReview = async () => {
    if (!courseId) return
    setSubmitting(true)
    try {
      const updated = await coursesApi.submitForReview(courseId)
      setCourse(updated)
      setIsPublished(updated.isPublished)
      toast.success('Sent for review. An administrator will take a look.')
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setSubmitting(false)
    }
  }

  /**
   * Taking a live course back down. The API treats a creator asking to publish again as a
   * fresh submission - an approved course goes back to PendingReview - so the confirmation
   * has to say that before they give up their place in the catalogue. The body is built from
   * the loaded course rather than the form, so unpublishing does not quietly commit edits
   * the creator has not saved yet.
   */
  const unpublishCourse = () => {
    if (!courseId || !course) return

    ask({
      title: 'Unpublish this course?',
      message:
        'It leaves the catalogue straight away and nobody new can enrol. Students already enrolled keep their access and their progress. Publishing it again counts as a new submission: it has to go through administrator review before anyone can see it.',
      confirmLabel: 'Unpublish',
      tone: 'danger',
      size: 'md',
      onConfirm: async () => {
        try {
          await coursesApi.update(courseId, {
            title: course.title,
            description: course.description,
            summary: course.summary ?? undefined,
            category: course.category,
            thumbnailUrl: course.thumbnailUrl ?? null,
            prerequisites: course.prerequisites.map((p) => ({
              text: p.text,
              courseId: p.courseId ?? null,
            })),
            isFree: course.isFree,
            price: course.price,
            currency: course.currency,
            isPublished: false,
          })
          setIsPublished(false)
          await reload()
          toast.success('Course unpublished. It is no longer in the catalogue.')
        } catch (err) {
          toast.error(toApiError(err).message)
        }
      },
    })
  }

  const removeCourse = () => {
    if (!courseId) return

    ask({
      title: 'Delete this course?',
      message: 'Every enrolment and all student progress goes with it. This cannot be undone.',
      confirmLabel: 'Delete course',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await coursesApi.remove(courseId)
          toast.success('Course deleted.')
          navigate('/app/studio')
        } catch (err) {
          toast.error(toApiError(err).message)
        }
      },
    })
  }

  const removeLesson = (lessonId: string, title: string) => {
    if (!courseId) return

    ask({
      title: 'Remove this lesson?',
      message: `“${title}” and any progress students made through it will be deleted.`,
      confirmLabel: 'Remove',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await coursesApi.removeLesson(courseId, lessonId)
          await reload()
          toast.success('Lesson removed.')
        } catch (err) {
          toast.error(toApiError(err).message)
        }
      },
    })
  }

  /**
   * Section edits all take the same shape: run the call, reload, report. Wrapping them
   * keeps one spinner and one error path rather than five copies of the same try block.
   */
  const runSectionChange = async (work: () => Promise<unknown>, done: string) => {
    if (!courseId) return false
    setSectionBusy(true)
    try {
      await work()
      await reload()
      toast.success(done)
      return true
    } catch (err) {
      toast.error(toApiError(err).message)
      return false
    } finally {
      setSectionBusy(false)
    }
  }

  /**
   * Naming a section goes through a real dialog rather than window.prompt. Browsers
   * block prompt() in more and more contexts - it throws outright in some embedded ones,
   * which took the whole click handler down with it - and a native box could not match
   * the rest of the form anyway.
   */
  const saveSection = (title: string) => {
    const section = sectionDialog.section
    if (section && title === section.title) {
      setSectionDialog({ open: false, section: null })
      return
    }

    void runSectionChange(
      () =>
        section
          ? coursesApi.renameSection(courseId!, section.id, title)
          : coursesApi.addSection(courseId!, title),
      section ? 'Section renamed.' : 'Section added.',
      // Closed only on success, so a failed save leaves the name the creator typed in
      // the box to try again rather than making them type it twice.
    ).then((ok) => ok && setSectionDialog({ open: false, section: null }))
  }

  const removeSection = (section: CourseSection, count: number) =>
    ask({
      title: `Remove “${section.title}”?`,
      message: count === 0
        ? 'The heading is removed. Nothing else changes.'
        : `The heading is removed. Its ${count} ${count === 1 ? 'lesson stays' : 'lessons stay'} in the course, filed outside any section.`,
      confirmLabel: 'Remove section',
      tone: 'danger',
      onConfirm: async () => {
        await runSectionChange(() => coursesApi.removeSection(courseId!, section.id), 'Section removed.')
      },
    })

  /** Swaps a section with its neighbour and sends the whole order back. */
  const moveSection = (index: number, delta: number) => {
    const next = [...sections]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    void runSectionChange(
      () => coursesApi.reorderSections(courseId!, next.map((x) => x.id)),
      'Order updated.',
    )
  }

  const uploadThumbnail = async (file: File) => {
    try {
      const stored = await uploadsApi.image(file)
      setThumbnailUrl(stored.url)
      toast.success('Cover image uploaded.')
    } catch (err) {
      toast.error(toApiError(err).message)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    )
  }

  const lessons = (course?.lessons ?? []).slice().sort((a, b) => a.position - b.position)
  const sections = (course?.sections ?? []).slice().sort((a, b) => a.position - b.position)
  const groups = groupLessons(sections, lessons)

  /**
   * Lessons and publishing need a course to hang off, so a brand new one is a three-stage
   * form that ends in "Create course" and reopens as the full five.
   */
  const steps: Step[] = isNew
    ? [
        { id: 'basics', title: 'Course details' },
        { id: 'prerequisites', title: 'Prerequisites' },
        { id: 'pricing', title: 'Pricing' },
      ]
    : [
        { id: 'basics', title: 'Course details' },
        { id: 'prerequisites', title: 'Prerequisites' },
        { id: 'pricing', title: 'Pricing' },
        { id: 'lessons', title: 'Lessons' },
        { id: 'publishing', title: 'Publishing' },
      ]

  const stage = steps[Math.min(step, steps.length - 1)]!.id
  const onLastStep = step >= steps.length - 1
  // The only hard requirement, and it all lives on the first stage - so block leaving it
  // rather than letting someone reach the end and find out there.
  const basicsComplete = Boolean(title.trim() && description.trim())
  // Priced courses need a figure. Native `required` cannot enforce it from another stage,
  // where the input is not mounted, so the rule is checked here instead.
  const canSave = basicsComplete && (isFree || price > 0)

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/app/studio"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-muted transition hover:text-teal-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Creator studio
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {!isNew && course && (
            <>
              <ReviewStatusBadge status={course.reviewStatus} isPublished={course.isPublished} />
              <Link to={`/app/courses/${course.slug}`}>
                <Button variant="ghost" size="sm">Preview</Button>
              </Link>
              {course.isPublished && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={unpublishCourse}
                  icon={<EyeOff className="h-4 w-4" />}
                >
                  Unpublish
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={removeCourse}
                icon={<Trash2 className="h-4 w-4" />}
              >
                Delete
              </Button>
            </>
          )}
          <Link to="/app/studio">
            <Button variant="ghost" size="sm">Cancel</Button>
          </Link>
        </div>
      </div>

      <h1 className="mb-3 font-display text-[28px] font-semibold tracking-tight text-ink">
        {isNew ? 'New course' : title || 'Untitled course'}
      </h1>

      {course && course.reviewNotes.length > 0 && (
        <ReviewFeedback notes={course.reviewNotes} status={course.reviewStatus} className="mb-3" />
      )}

      {/* Rail beside the form rather than above it. The Lessons stage can run to dozens
          of rows, and a header stepper scrolls away exactly when someone wants to know
          where they are; a sticky rail does not. Below lg it stacks back on top. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2 lg:grid-cols-[210px_minmax(0,1fr)]">
        <Stepper
          orientation="vertical"
          steps={steps}
          current={step}
          // Jumping is allowed backwards always, and forwards only once the required
          // fields are in - the same rule the Next button follows.
          onSelect={(next) => {
            if (next <= step || basicsComplete) goToStep(next)
          }}
          className="mb-2 lg:sticky lg:top-24 lg:self-start"
        />

      <form onSubmit={save} className="space-y-3">
        {/* The stage slides in from the side you came from, and the card eases its own
            height so the page does not jump between a short stage and a long one. Keyed
            on the stage, so the animation replays on every move. */}
        <motion.div layout transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}>
          <motion.div
            key={stage}
            initial={{ opacity: 0, x: direction * 24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          >
          {/*
            Stages are mounted one at a time rather than hidden with CSS. Every value lives
            in this component's state, so unmounting loses nothing - and a `required` input
            inside a display:none section makes Chrome refuse to submit the form at all,
            with an unfocusable-control error the user never sees an explanation for.
          */}
          {stage === 'basics' && (
          <section className="card p-6">
            <h2 className="mb-5 font-display text-[16px] font-semibold text-ink">The basics</h2>

            <div className="space-y-4">
              <Input
                label="Course title"
                required
                placeholder="Design Systems from Scratch"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />

              <Input
                label="One-line summary"
                hint="Shown on the course card. Keep it under 140 characters."
                maxLength={300}
                placeholder="Build a component library that survives three redesigns."
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
              />

              <div>
                <span className="label">Full description</span>
                <RichTextEditor
                  value={description}
                  onChange={setDescription}
                  placeholder="What the course covers and who it is for."
                />
                <p className="mt-1.5 text-[12.5px] text-ink-faint">
                  Headings, lists and emphasis are shown to students exactly as you format
                  them here.
                </p>
              </div>

              <div>
                <label htmlFor="category" className="label">Category</label>
                {/* Keep the course's own category selectable even if it was later hidden. */}
                <Select
                  id="category"
                  ariaLabel="Category"
                  align="left"
                  full
                  value={category}
                  onChange={setCategory}
                  options={(categories.includes(category) ? categories : [category, ...categories])
                    .map((option) => ({ value: option, label: option }))}
                />
              </div>

              {/* Cover */}
              <div>
                <span className="label">Cover image</span>
                <div className="flex items-center gap-4">
                  <div className="h-20 w-32 shrink-0 overflow-hidden rounded-xl border border-line bg-sunken">
                    {thumbnailUrl ? (
                      <img src={resolveMedia(thumbnailUrl)} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[11px] text-ink-faint">
                        No image
                      </div>
                    )}
                  </div>
                  <label className="cursor-pointer">
                    <span className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-[13px] font-medium text-ink transition hover:bg-sunken">
                      <Upload className="h-3.5 w-3.5" />
                      {thumbnailUrl ? 'Replace' : 'Upload'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (file) void uploadThumbnail(file)
                      }}
                    />
                  </label>
                  {thumbnailUrl && (
                    <button
                      type="button"
                      onClick={() => setThumbnailUrl(null)}
                      className="text-[13px] font-medium text-amber-700 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
          )}

          {stage === 'prerequisites' && (
          <section className="card p-6">
            <h2 className="mb-1 font-display text-[16px] font-semibold text-ink">Prerequisites</h2>
            <p className="mb-4 text-[13.5px] text-ink-muted">
              What should somebody already know? Leave it empty if the course starts from zero.
            </p>

            <PrerequisiteEditor
              value={prerequisites}
              onChange={setPrerequisites}
              excludeCourseId={courseId}
            />

            <p className="mt-3 text-[12.5px] leading-relaxed text-ink-faint">
              A prerequisite can point at another course on CourseBridge. Start typing and pick
              one from the list — students will see it as a link and can go straight there.
              Type anything else and press Add to keep it as plain text.
            </p>
          </section>
          )}

          {stage === 'pricing' && (
          <section className="card p-6">
            <h2 className="mb-5 font-display text-[16px] font-semibold text-ink">Pricing</h2>

            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { free: true, title: 'Free', body: 'Anyone with an account can enrol.' },
                  { free: false, title: 'Paid', body: 'Students pay once for lifetime access.' },
                ].map((option) => (
                  <button
                    key={option.title}
                    type="button"
                    onClick={() => setIsFree(option.free)}
                    className={cn(
                      'rounded-xl border p-4 text-left transition',
                      isFree === option.free
                        ? 'border-teal-600 bg-teal-50/70 ring-4 ring-teal-500/10'
                        : 'border-line bg-surface hover:border-teal-300',
                    )}
                  >
                    <p className="font-display text-[15px] font-semibold text-ink">{option.title}</p>
                    <p className="mt-0.5 text-[13px] text-ink-muted">{option.body}</p>
                  </button>
                ))}
              </div>

              {!isFree && (
                <>
                  <Input
                    label="Price (EUR)"
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={price || ''}
                    onChange={(e) => setPrice(Number(e.target.value))}
                    hint="A paid course needs a price above zero."
                  />
                  <CommissionNote price={price} terms={pricingTerms} />
                </>
              )}
            </div>
          </section>
          )}

          {/* Lessons */}
          {!isNew && stage === 'lessons' && (
            <section className="card p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-[16px] font-semibold text-ink">Lessons</h2>
                  <p className="mt-0.5 text-[13.5px] text-ink-muted">
                    {lessons.length} {lessons.length === 1 ? 'lesson' : 'lessons'}
                    {sections.length > 0 &&
                      ` in ${sections.length} ${sections.length === 1 ? 'section' : 'sections'}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={<Plus className="h-4 w-4" />}
                    disabled={sectionBusy}
                    onClick={() => setSectionDialog({ open: true, section: null })}
                  >
                    Add section
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    icon={<Plus className="h-4 w-4" />}
                    onClick={() => setLessonModal({ open: true, lesson: null, sectionId: null })}
                  >
                    Add lesson
                  </Button>
                </div>
              </div>

              {lessons.length === 0 && sections.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line bg-canvas px-4 py-8 text-center text-[13.5px] text-ink-muted">
                  No lessons yet. A course needs at least one before it is worth publishing.
                  Group them into sections once there are enough to need headings.
                </p>
              ) : (
                /* One block per section, then whatever is still unfiled. Sections are
                   optional: with none, groupLessons returns a single unnamed group and this
                   renders exactly the flat list it always did. */
                <div className="space-y-5">
                  {groups.map(({ section, lessons: items }, index) => {
                    const key = section?.id ?? 'ungrouped'
                    // Nothing to click when a course has no sections, so that group can
                    // never be folded away.
                    const headed = Boolean(section) || groups.length > 1
                    const open = !headed || !collapsed.has(key)

                    return (
                    <div key={key}>
                      {section ? (
                        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl bg-sunken px-3 py-2">
                          {/* Only the title area toggles. The toolbar beside it holds five
                              controls of its own, and a header that swallowed those clicks
                              would collapse the section every time you tried to rename it. */}
                          <button
                            type="button"
                            onClick={() => toggleSection(key)}
                            aria-expanded={open}
                            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left"
                          >
                            <ChevronDown
                              aria-hidden
                              className={cn(
                                'h-4 w-4 shrink-0 text-ink-faint transition-transform duration-150',
                                !open && '-rotate-90',
                              )}
                            />
                            <span className="min-w-0">
                              <span className="block truncate text-[14px] font-semibold text-ink">
                                {section.title}
                              </span>
                              <span className="text-[12px] text-ink-faint">
                                {items.length} {items.length === 1 ? 'lesson' : 'lessons'}
                                {items.length > 0 && ` · ${clock(groupSeconds(items))}`}
                              </span>
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={sectionBusy || index === 0}
                            onClick={() => moveSection(index, -1)}
                            aria-label={`Move ${section.title} up`}
                            className="rounded-lg p-1.5 text-ink-faint transition enabled:hover:bg-surface enabled:hover:text-ink disabled:opacity-40"
                          >
                            <ChevronUp className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={sectionBusy || index >= sections.length - 1}
                            onClick={() => moveSection(index, 1)}
                            aria-label={`Move ${section.title} down`}
                            className="rounded-lg p-1.5 text-ink-faint transition enabled:hover:bg-surface enabled:hover:text-ink disabled:opacity-40"
                          >
                            <ChevronDown className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={sectionBusy}
                            onClick={() => setSectionDialog({ open: true, section })}
                            className="rounded-lg px-2.5 py-1 text-[13px] font-medium text-ink-muted transition hover:bg-surface hover:text-ink"
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            disabled={sectionBusy}
                            onClick={() => removeSection(section, items.length)}
                            aria-label={`Remove section ${section.title}`}
                            className="rounded-lg p-1.5 text-ink-faint transition hover:bg-amber-50 hover:text-amber-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setLessonModal({ open: true, lesson: null, sectionId: section.id })
                            }
                            className="rounded-lg px-2.5 py-1 text-[13px] font-medium text-teal-700 transition hover:bg-teal-50"
                          >
                            Add lesson
                          </button>
                        </div>
                      ) : (
                        groups.length > 1 && (
                          <button
                            type="button"
                            onClick={() => toggleSection(key)}
                            aria-expanded={open}
                            className="mb-2 flex items-center gap-2 px-3 text-[12px] font-semibold uppercase tracking-wide text-ink-faint"
                          >
                            <ChevronDown
                              aria-hidden
                              className={cn('h-3.5 w-3.5 transition-transform duration-150', !open && '-rotate-90')}
                            />
                            Not in a section
                          </button>
                        )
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
                      {items.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-line bg-canvas px-4 py-5 text-center text-[13px] text-ink-faint">
                          Nothing filed here yet.
                        </p>
                      ) : (
                        <ol className="space-y-2">
                          {items.map((lesson) => (
                            <li
                              key={lesson.id}
                              className="flex items-center gap-3 rounded-xl border border-line bg-canvas px-3.5 py-3"
                            >
                              <GripVertical className="h-4 w-4 shrink-0 text-ink-faint" aria-hidden />
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-50 text-[12px] font-semibold text-teal-700">
                                {lesson.position}
                              </span>

                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[14px] font-medium text-ink">{lesson.title}</p>
                                <div className="mt-0.5 flex flex-wrap items-center gap-3 text-[12px] text-ink-faint">
                                  <span>{clock(lesson.durationSeconds)}</span>
                                  {lesson.videoUrl && (
                                    <span className="inline-flex items-center gap-1">
                                      <VideoIcon className="h-3 w-3" />
                                      video
                                    </span>
                                  )}
                                  {lesson.resources.filter((r) => r.kind === 'Pdf').length > 0 && (
                                    <span className="inline-flex items-center gap-1">
                                      <FileText className="h-3 w-3" />
                                      {lesson.resources.filter((r) => r.kind === 'Pdf').length} PDF
                                    </span>
                                  )}
                                  {lesson.isPreview && <Badge tone="amber">Preview</Badge>}
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => setLessonModal({ open: true, lesson, sectionId: lesson.sectionId ?? null })}
                                className="rounded-lg px-2.5 py-1 text-[13px] font-medium text-ink-muted transition hover:bg-sunken hover:text-ink"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => removeLesson(lesson.id, lesson.title)}
                                aria-label={`Remove ${lesson.title}`}
                                className="rounded-lg p-1.5 text-ink-faint transition hover:bg-amber-50 hover:text-amber-700"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </li>
                          ))}
                        </ol>
                      )}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {/* Publishing */}
          {!isNew && course && stage === 'publishing' && (
            <section className="card p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-[16px] font-semibold text-ink">Publishing</h2>
                <ReviewStatusBadge status={course.reviewStatus} isPublished={course.isPublished} />
              </div>

              {course.isPublished ? (
                <>
                  <p className="text-[13.5px] leading-relaxed text-ink-muted">
                    This course is live in the catalogue. Unpublishing hides it from new students;
                    anyone already enrolled keeps their access.
                  </p>
                  <Switch
                    className="mt-4"
                    label="Listed in the catalogue"
                    checked={isPublished}
                    onChange={setIsPublished}
                  />
                </>
              ) : course.reviewStatus === 'PendingReview' ? (
                <p className="text-[13.5px] leading-relaxed text-ink-muted">
                  Waiting for an administrator to review it. You can keep editing — they will see
                  the latest version.
                </p>
              ) : (
                <>
                  <p className="text-[13.5px] leading-relaxed text-ink-muted">
                    Courses are reviewed before they go live, so students only ever see material
                    that has been checked against the community guidelines. Add your lessons, then
                    send it over.
                  </p>
                  <Button
                    type="button"
                    className="mt-4"
                    loading={submitting}
                    onClick={submitForReview}
                    icon={<Send className="h-4 w-4" />}
                  >
                    {course.reviewStatus === 'ChangesRequested' || course.reviewStatus === 'Rejected'
                      ? 'Resubmit for review'
                      : 'Submit for review'}
                  </Button>
                </>
              )}
            </section>
          )}
          </motion.div>
        </motion.div>

        <div className="flex flex-wrap items-center justify-between gap-3 pb-6">
          <Button
            type="button"
            variant="secondary"
            disabled={step === 0}
            onClick={() => goToStep(Math.max(0, step - 1))}
            icon={<ArrowLeft className="h-4 w-4" />}
          >
            Back
          </Button>

          <div className="flex items-center gap-2">
            {/*
              An existing course can be saved from any stage. Making someone walk to the
              end to keep a one-word edit would be the wizard getting in the way of the
              work; a new course has nothing to save until it is created.
            */}
            {!isNew && !onLastStep && (
              <Button type="submit" variant="secondary" loading={saving} disabled={!canSave}>
                Save changes
              </Button>
            )}

            {onLastStep ? (
              <Button type="submit" loading={saving} disabled={!canSave}>
                {isNew ? 'Create course' : 'Save changes'}
              </Button>
            ) : (
              <Button
                type="button"
                disabled={!basicsComplete}
                onClick={() => goToStep(Math.min(steps.length - 1, step + 1))}
              >
                Next
                <ArrowRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      </form>
      </div>

      {courseId && (
        <LessonModal
          courseId={courseId}
          open={lessonModal.open}
          lesson={lessonModal.lesson}
          sections={sections}
          defaultSectionId={lessonModal.sectionId}
          nextPosition={lessons.length + 1}
          onClose={() => setLessonModal({ open: false, lesson: null, sectionId: null })}
          onSaved={reload}
        />
      )}

      <SectionDialog
        open={sectionDialog.open}
        section={sectionDialog.section}
        busy={sectionBusy}
        onClose={() => setSectionDialog({ open: false, section: null })}
        onSave={saveSection}
      />

      <ConfirmDialog {...dialogProps} />
    </div>
  )
}

function LessonModal({
  courseId,
  open,
  lesson,
  sections,
  defaultSectionId,
  nextPosition,
  onClose,
  onSaved,
}: {
  courseId: string
  open: boolean
  lesson: Lesson | null
  sections: CourseSection[]
  defaultSectionId: string | null
  nextPosition: number
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [durationSeconds, setDurationSeconds] = useState(0)
  const [isPreview, setIsPreview] = useState(false)
  const [sectionId, setSectionId] = useState<string>('')
  const [resources, setResources] = useState<Omit<LessonResource, 'id'>[]>([])
  const [uploading, setUploading] = useState<'video' | 'pdf' | 'captions' | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setTitle(lesson?.title ?? '')
    setDescription(lesson?.description ?? '')
    setVideoUrl(lesson?.videoUrl ?? null)
    setDurationSeconds(lesson?.durationSeconds ?? 0)
    setIsPreview(lesson?.isPreview ?? false)
    // '' is the "No section" option. An existing lesson keeps where it is filed; a new
    // one starts in whichever section the button that opened this belonged to.
    setSectionId(lesson ? (lesson.sectionId ?? '') : (defaultSectionId ?? ''))
    setResources(
      lesson?.resources.map(({ kind, title: t, url, sizeBytes }) => ({ kind, title: t, url, sizeBytes })) ?? [],
    )
  }, [open, lesson, defaultSectionId])

  /** Reads the real runtime out of the uploaded file so progress maths is accurate. */
  const probeDuration = (file: File) =>
    new Promise<number>((resolve) => {
      const video = document.createElement('video')
      video.preload = 'metadata'
      video.onloadedmetadata = () => {
        URL.revokeObjectURL(video.src)
        resolve(Math.round(video.duration) || 0)
      }
      video.onerror = () => resolve(0)
      video.src = URL.createObjectURL(file)
    })

  const uploadVideo = async (file: File) => {
    setUploading('video')
    try {
      const [stored, seconds] = await Promise.all([uploadsApi.video(file), probeDuration(file)])
      setVideoUrl(stored.url)
      if (seconds > 0) setDurationSeconds(seconds)
      toast.success('Video uploaded.')
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setUploading(null)
    }
  }

  const uploadPdf = async (file: File) => {
    setUploading('pdf')
    try {
      const stored = await uploadsApi.pdf(file)
      setResources((prev) => [
        ...prev,
        { kind: 'Pdf', title: file.name.replace(/\.pdf$/i, ''), url: stored.url, sizeBytes: stored.sizeBytes },
      ])
      toast.success('PDF attached.')
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setUploading(null)
    }
  }

  // Optional event: the form still submits on Enter, but the save button now lives in
  // the drawer's pinned footer, outside the <form>, and calls this directly.
  const captionsFile = resources.find((r) => r.kind === 'Captions')
  const [retrying, setRetrying] = useState(false)

  const retryTranscription = async () => {
    if (!lesson) return
    setRetrying(true)
    try {
      await coursesApi.transcribe(courseId, lesson.id)
      await onSaved()
      toast.success('Back in the queue. Captions will appear here when they are ready.')
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setRetrying(false)
    }
  }

  const uploadCaptions = async (file: File) => {
    setUploading('captions')
    try {
      const stored = await uploadsApi.captions(file)
      // One track per lesson: a second would simply hide the first.
      setResources((prev) => [
        ...prev.filter((r) => r.kind !== 'Captions'),
        { kind: 'Captions', title: file.name, url: stored.url, sizeBytes: stored.sizeBytes },
      ])
      toast.success('Captions attached.')
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setUploading(null)
    }
  }

  const submit = async (event?: React.FormEvent) => {
    event?.preventDefault()
    setSaving(true)

    const body = {
      sectionId: sectionId || null,
      title: title.trim(),
      description: description.trim() || undefined,
      position: lesson?.position ?? nextPosition,
      videoUrl,
      durationSeconds,
      isPreview,
      resources: resources.map((r) => ({ ...r })),
    }

    try {
      if (lesson) await coursesApi.updateLesson(courseId, lesson.id, body)
      else await coursesApi.addLesson(courseId, body)

      await onSaved()
      toast.success(lesson ? 'Lesson updated.' : 'Lesson added.')
      onClose()
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      widthPercent={46}
      title={lesson ? 'Edit lesson' : 'Add a lesson'}
      description="Video, notes and any worksheets that go with it."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={saving} disabled={!title.trim()} onClick={() => void submit()}>
            {lesson ? 'Save lesson' : 'Add lesson'}
          </Button>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Input
          label="Lesson title"
          required
          placeholder="Colour and type scales"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />

        {sections.length > 0 && (
          <div>
            <span className="label">Section</span>
            <Select<string>
              value={sectionId}
              onChange={setSectionId}
              ariaLabel="Section"
              sizing="field"
              align="left"
              options={[
                { value: '', label: 'No section' },
                ...sections.map((s) => ({ value: s.id, label: s.title })),
              ]}
            />
            <p className="mt-1.5 text-[12.5px] text-ink-faint">
              Moving a lesson between sections renumbers the course for you.
            </p>
          </div>
        )}

        <Textarea
          label="Notes"
          rows={4}
          hint="Shown under the video. Markdown is not rendered, plain text is fine."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />

        {/* Video */}
        <div>
          <span className="label">Video</span>
          {videoUrl ? (
            <div className="flex items-center gap-3 rounded-xl border border-line bg-canvas px-3.5 py-3">
              <VideoIcon className="h-4 w-4 shrink-0 text-teal-600" />
              <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">{videoUrl}</span>
              <button
                type="button"
                onClick={() => setVideoUrl(null)}
                aria-label="Remove video"
                className="rounded-lg p-1.5 text-ink-faint transition hover:bg-sunken hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-canvas px-4 py-6 text-[13.5px] text-ink-muted transition hover:border-teal-300 hover:bg-teal-50/40">
              {uploading === 'video' ? (
                'Uploading…'
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  Upload an MP4 or WebM
                </>
              )}
              <input
                type="file"
                accept="video/mp4,video/webm,video/ogg,video/quicktime"
                className="hidden"
                disabled={uploading !== null}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void uploadVideo(file)
                }}
              />
            </label>
          )}
        </div>

        <Input
          label="Runtime (seconds)"
          type="number"
          min={0}
          hint="Filled in automatically when you upload a video. Drives the progress percentages."
          value={durationSeconds || ''}
          onChange={(e) => setDurationSeconds(Number(e.target.value))}
        />

        {/* PDFs */}
        <div>
          <span className="label">Worksheets and PDFs</span>
          {resources.some((r) => r.kind === 'Pdf') && (
            <ul className="mb-2 space-y-2">
              {resources.filter((r) => r.kind === 'Pdf').map((resource) => (
                <li
                  key={resource.url}
                  className="flex items-center gap-3 rounded-xl border border-line bg-canvas px-3.5 py-2.5"
                >
                  <FileText className="h-4 w-4 shrink-0 text-amber-600" />
                  <input
                    value={resource.title}
                    onChange={(e) =>
                      setResources((prev) =>
                        prev.map((r) => (r.url === resource.url ? { ...r, title: e.target.value } : r)),
                      )
                    }
                    aria-label="Resource title"
                    className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink focus:outline-none"
                  />
                  <span className="shrink-0 text-[12px] text-ink-faint">{bytes(resource.sizeBytes)}</span>
                  <button
                    type="button"
                    onClick={() => setResources((prev) => prev.filter((r) => r.url !== resource.url))}
                    aria-label={`Remove ${resource.title}`}
                    className="rounded-lg p-1.5 text-ink-faint transition hover:bg-sunken hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-canvas px-4 py-4 text-[13.5px] text-ink-muted transition hover:border-amber-300 hover:bg-amber-50/40">
            {uploading === 'pdf' ? (
              'Uploading…'
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Attach a PDF
              </>
            )}
            <input
              type="file"
              accept="application/pdf"
              className="hidden"
              disabled={uploading !== null}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void uploadPdf(file)
              }}
            />
          </label>
        </div>

        {/* Captions */}
        <div>
          <span className="label">Captions</span>
          {/* What the platform is doing about captions, when it is doing anything. The
              creator cannot act on a running job, but they can see that one exists -
              otherwise a track appearing by itself ten minutes later is a mystery. */}
          {!captionsFile && lesson && lesson.transcriptionStatus && lesson.transcriptionStatus !== 'None' && (
            <div
              className={cn(
                'mb-2 flex flex-wrap items-center gap-2 rounded-xl border px-3.5 py-2.5 text-[13px]',
                lesson.transcriptionStatus === 'Failed'
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-line bg-canvas text-ink-muted',
              )}
            >
              {lesson.transcriptionStatus === 'Queued' && 'Queued for automatic captions.'}
              {lesson.transcriptionStatus === 'Running' && 'Generating captions…'}
              {lesson.transcriptionStatus === 'Ready' && 'Captions were generated for this lesson.'}
              {lesson.transcriptionStatus === 'Failed' && (
                <>
                  <span className="min-w-0 flex-1">
                    {lesson.transcriptionError ?? 'Automatic captions could not be generated.'}
                  </span>
                  <button
                    type="button"
                    disabled={retrying}
                    onClick={() => void retryTranscription()}
                    className="font-semibold text-amber-800 underline-offset-2 hover:underline disabled:opacity-50"
                  >
                    {retrying ? 'Queueing…' : 'Try again'}
                  </button>
                </>
              )}
            </div>
          )}

          {captionsFile ? (
            <div className="flex items-center gap-3 rounded-xl border border-line bg-canvas px-3.5 py-2.5">
              <CaptionsIcon className="h-4 w-4 shrink-0 text-teal-600" />
              <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">{captionsFile.title}</span>
              <button
                type="button"
                onClick={() => setResources((prev) => prev.filter((r) => r.kind !== 'Captions'))}
                aria-label="Remove captions"
                className="rounded-lg p-1.5 text-ink-faint transition hover:bg-sunken hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-canvas px-4 py-4 text-[13.5px] text-ink-muted transition hover:border-teal-300 hover:bg-teal-50/40">
              {uploading === 'captions' ? (
                'Uploading…'
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  Upload a .vtt subtitle track
                </>
              )}
              <input
                type="file"
                accept=".vtt,text/vtt"
                className="hidden"
                disabled={uploading !== null}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void uploadCaptions(file)
                }}
              />
            </label>
          )}
          <p className="mt-1.5 text-[12.5px] text-ink-faint">
            Subtitles students can switch on, and the transcript they can search and click
            to jump through the lesson. A track you upload here is never replaced by an
            automatic one.
          </p>
        </div>

        <Switch
          label="Free preview"
          description="Anyone can watch this lesson without enrolling."
          checked={isPreview}
          onChange={setIsPreview}
        />

        {/* A hidden submit keeps Enter working now that the visible one sits in the
            drawer footer, outside this form. */}
        <button type="submit" className="hidden" tabIndex={-1} aria-hidden />
      </form>
    </Drawer>
  )
}

/** Name a new section, or rename an existing one. */
function SectionDialog({
  open,
  section,
  busy,
  onClose,
  onSave,
}: {
  open: boolean
  section: CourseSection | null
  busy: boolean
  onClose: () => void
  onSave: (title: string) => void
}) {
  const [title, setTitle] = useState('')

  useEffect(() => {
    if (open) setTitle(section?.title ?? '')
  }, [open, section])

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={section ? 'Rename section' : 'Add a section'}
      description="A heading for a run of lessons, like “Getting started” or “Deployment”."
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const value = title.trim()
          if (value) onSave(value)
        }}
        className="space-y-4"
      >
        <Input
          label="Section name"
          required
          autoFocus
          placeholder="Getting started"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy} disabled={!title.trim()}>
            {section ? 'Save name' : 'Add section'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

/**
 * What the creator actually takes home at the price they have typed.
 *
 * The commission is a platform setting rather than a constant, and a creator setting a
 * price is the one moment it matters to them - quoting it here beats their finding out
 * from the payout page after the first sale. Silent when the rate is unknown or zero:
 * an unexplained "0% applies" reads as a bug.
 */
function CommissionNote({ price, terms }: { price: number; terms: PricingTerms | null }) {
  if (!terms || !price || price <= 0) return null

  const capped = terms.commissionCap > 0
  const share = Math.min(
    Math.round(price * (terms.commissionPercent / 100) * 100) / 100,
    capped ? terms.commissionCap : Infinity,
  )
  // Mirrors the server: the cap binds the percentage only, and the total never exceeds
  // what the student paid.
  const fee = Math.min(price, share + terms.orderFee)
  const earnings = Math.round((price - fee) * 100) / 100

  if (fee <= 0) return null

  // Cents, unlike the app's usual whole-euro `money`: this is the figure the creator is
  // paid, and rounding 67.15 to 67 in the very sentence that quotes it is not acceptable.
  const exact = (amount: number) =>
    new Intl.NumberFormat('en-IE', { style: 'currency', currency: terms.currency }).format(amount)

  return (
    <p className="rounded-xl bg-sunken px-4 py-3 text-[13.5px] leading-relaxed text-ink-muted">
      A platform commission of {terms.commissionPercent}%
      {capped && `, capped at ${exact(terms.commissionCap)} per enrolment`}
      {terms.orderFee > 0 && `, plus ${exact(terms.orderFee)} per enrolment`}
      {' '}applies. That is {exact(fee)} of this price. Students pay {exact(price)}; you receive{' '}
      <span className="font-semibold text-ink">{exact(earnings)}</span>.
    </p>
  )
}
