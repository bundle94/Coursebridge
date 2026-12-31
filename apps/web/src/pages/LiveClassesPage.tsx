import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarPlus, Users } from 'lucide-react'
import { PageHeader } from '../components/AppShell'
import { Button } from '../components/ui/Button'
import { Select } from '../components/ui/Select'
import { Modal } from '../components/ui/Modal'
import { Skeleton } from '../components/ui/Skeleton'
import { Switch } from '../components/ui/Switch'
import { MultiDatePicker } from '../components/ui/MultiDatePicker'
import { Input, Textarea } from '../components/ui/Field'
import { UpgradePrompt } from '../components/UpgradePrompt'
import { coursesApi, liveApi } from '../api/endpoints'
import { toApiError } from '../api/client'
import { toast } from '../store/toast'
import { useAuth } from '../store/auth'
import { ClassBoard } from '../features/live/ClassBoard'
import type { CourseListItem } from '../lib/types'

export function LiveClassesPage() {
  const { user, can } = useAuth()
  const [scheduling, setScheduling] = useState(false)
  // Bumped after scheduling so the board refetches its month.
  const [reloadKey, setReloadKey] = useState(0)
  const canHost = can('HostLiveClass')
  const canJoin = can('JoinLiveClass') || canHost

  const refresh = () => setReloadKey((n) => n + 1)

  if (!canJoin) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Online classes" />
        <UpgradePrompt
          tier="Pro"
          feature="Live classes in the browser"
          description="Pro lets you join the group sessions your creators run, with video, audio and a text side-channel. No installs."
        />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Online classes"
        description={
          canHost
            ? 'The classes you are running, a day at a time. Sessions run in the browser over WebRTC.'
            : 'Classes for the courses you are on, a day at a time. Sessions run in the browser over WebRTC.'
        }
        actions={
          canHost && (
            <Button icon={<CalendarPlus className="h-4 w-4" />} onClick={() => setScheduling(true)}>
              Schedule a class
            </Button>
          )
        }
      />

      {/* One board for both sides: a creator sees what they host, a student what they
          may attend. */}
      {user && (
        <ClassBoard
          viewerId={user.id}
          hostedOnly={canHost}
          onChanged={refresh}
          reloadKey={reloadKey}
        />
      )}

      {canHost && (
        <ScheduleModal open={scheduling} onClose={() => setScheduling(false)} onScheduled={refresh} />
      )}
    </div>
  )
}

function ScheduleModal({
  open,
  onClose,
  onScheduled,
}: {
  open: boolean
  onClose: () => void
  onScheduled: () => void
}) {
  // null until the list arrives. An empty array would be indistinguishable from "you
  // have no courses", so the modal flashed that message every time it opened.
  const [courses, setCourses] = useState<CourseListItem[] | null>(null)
  const [courseId, setCourseId] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [when, setWhen] = useState('')
  const [durationMinutes, setDurationMinutes] = useState(60)
  const [busy, setBusy] = useState(false)
  // A repeating class is the same class on several days, so the time is chosen once and
  // the days are chosen separately - a datetime-local per occurrence would be unusable.
  const [repeats, setRepeats] = useState(false)
  const [dates, setDates] = useState<string[]>([])
  const [timeOfDay, setTimeOfDay] = useState('10:00')

  useEffect(() => {
    if (!open) return
    void coursesApi
      .mine()
      .then((list) => {
        setCourses(list)
        if (list[0]) setCourseId(list[0].id)
      })
      .catch(() => setCourses([]))

    // Default to the next hour, in the local timezone the input expects.
    const next = new Date(Date.now() + 60 * 60 * 1000)
    next.setMinutes(0, 0, 0)
    const pad = (n: number) => n.toString().padStart(2, '0')
    setWhen(
      `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}T${pad(next.getHours())}:${pad(next.getMinutes())}`,
    )
    setTimeOfDay(`${pad(next.getHours())}:${pad(next.getMinutes())}`)
    setRepeats(false)
    setDates([])
  }, [open])

  // Each chosen day, at the one chosen time, as an instant in the viewer's own zone.
  const occurrences = [...dates].sort().map((day) => new Date(`${day}T${timeOfDay}`).toISOString())
  const ready = repeats ? dates.length > 0 : Boolean(when)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      const [first, ...rest] = repeats ? occurrences : [new Date(when).toISOString()]
      await liveApi.schedule({
        courseId,
        title: title.trim(),
        description: description.trim() || undefined,
        scheduledFor: first,
        repeatDates: rest.length ? rest : undefined,
        durationMinutes,
      })
      toast.success(
        rest.length ? `${rest.length + 1} classes scheduled.` : 'Class scheduled.',
      )
      onScheduled()
      onClose()
      setTitle('')
      setDescription('')
      setDates([])
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Schedule an online class"
      description="Everyone enrolled in the course sees it, and can join from their dashboard."
      // Wider than the default: with Repeats on this carries a calendar as well as a form.
      size="lg"
    >
      {courses === null ? (
        <div className="space-y-4 py-2">
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      ) : courses.length === 0 ? (
        <div className="py-4 text-center">
          <Users className="mx-auto h-6 w-6 text-ink-faint" />
          <p className="mt-3 text-sm text-ink-muted">
            You need a course before you can schedule a class for it.
          </p>
          <Link to="/app/studio/courses/new" className="mt-4 inline-block">
            <Button size="sm">Create a course</Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="live-course" className="label">Course</label>
            <Select
              id="live-course"
              ariaLabel="Course"
              align="left"
              full
              value={courseId}
              onChange={setCourseId}
              options={courses.map((course) => ({ value: course.id, label: course.title }))}
            />
          </div>

          <Input
            label="Title"
            required
            placeholder="Office hours: bring your questions"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <Textarea
            label="What will you cover?"
            hint="Optional, but it helps people decide whether to come."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <Switch
            label="Repeats"
            description="Run the same class on several days. Each date becomes its own class, so one can be moved or cancelled without touching the others."
            checked={repeats}
            onChange={setRepeats}
          />

          {repeats ? (
            <>
              <MultiDatePicker
                label="Dates"
                value={dates}
                onChange={setDates}
                max={30}
                hint="Tap each day it runs. Up to 30."
              />
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Starts at"
                  type="time"
                  required
                  value={timeOfDay}
                  onChange={(e) => setTimeOfDay(e.target.value)}
                />
                <Input
                  label="Length (minutes)"
                  type="number"
                  min={5}
                  max={480}
                  required
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                />
              </div>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Starts"
                type="datetime-local"
                required
                value={when}
                onChange={(e) => setWhen(e.target.value)}
              />
              <Input
                label="Length (minutes)"
                type="number"
                min={5}
                max={480}
                required
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={!title.trim() || !courseId || !ready}>
              {repeats && dates.length > 1 ? `Schedule ${dates.length} classes` : 'Schedule'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
