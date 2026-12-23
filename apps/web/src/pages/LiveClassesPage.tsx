import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarPlus, Clock, Radio, Users, Video } from 'lucide-react'
import { PageHeader } from '../components/AppShell'
import { Button } from '../components/ui/Button'
import { Select } from '../components/ui/Select'
import { Avatar } from '../components/ui/Avatar'
import { Badge } from '../components/ui/Badge'
import { EmptyState } from '../components/ui/EmptyState'
import { Skeleton } from '../components/ui/Skeleton'
import { Modal } from '../components/ui/Modal'
import { Input, Textarea } from '../components/ui/Field'
import { UpgradePrompt } from '../components/UpgradePrompt'
import { coursesApi, liveApi } from '../api/endpoints'
import { toApiError } from '../api/client'
import { toast } from '../store/toast'
import { useAuth } from '../store/auth'
import { timeZoneLabel } from '../lib/format'
import { useZonedTime } from '../hooks/useZonedTime'
import { cn } from '../lib/cn'
import type { CourseListItem, LiveClass } from '../lib/types'

export function LiveClassesPage() {
  const { user, can } = useAuth()
  const [classes, setClasses] = useState<LiveClass[] | null>(null)
  const [scheduling, setScheduling] = useState(false)
  const canHost = can('HostLiveClass')
  const canJoin = can('JoinLiveClass') || canHost

  const load = () => {
    void liveApi.upcoming().then(setClasses).catch(() => setClasses([]))
  }

  useEffect(load, [])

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
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Online classes"
        description="Classes that have not finished yet, for the courses you are part of. Sessions run in the browser over WebRTC."
        actions={
          canHost && (
            <Button icon={<CalendarPlus className="h-4 w-4" />} onClick={() => setScheduling(true)}>
              Schedule a class
            </Button>
          )
        }
      />

      {classes === null ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      ) : classes.length === 0 ? (
        <EmptyState
          icon={<Radio className="h-5 w-5" />}
          title="Nothing coming up"
          description={
            canHost
              ? 'Schedule a class for one of your courses and every enrolled student on Pro will see it here.'
              : 'When a creator schedules a class for a course you are enrolled in, it appears here.'
          }
          action={
            canHost && <Button onClick={() => setScheduling(true)}>Schedule a class</Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {classes.map((liveClass) => (
            <LiveClassRow
              key={liveClass.id}
              liveClass={liveClass}
              isHost={liveClass.hostId === user?.id}
              onChanged={load}
            />
          ))}
        </ul>
      )}

      {canHost && (
        <ScheduleModal open={scheduling} onClose={() => setScheduling(false)} onScheduled={load} />
      )}
    </div>
  )
}

function LiveClassRow({
  liveClass,
  isHost,
  onChanged,
}: {
  liveClass: LiveClass
  isHost: boolean
  onChanged: () => void
}) {
  const { format: zoned, timeZone } = useZonedTime()

  // Trust the clock as well as the status: the server reports Ended for an overdue class,
  // but a list left open in a tab can still go stale between refreshes.
  const endsAt = new Date(
    new Date(liveClass.scheduledFor).getTime() + liveClass.durationMinutes * 60_000,
  )
  const isOver = liveClass.status === 'Ended' || liveClass.status === 'Cancelled' || endsAt <= new Date()
  const live = liveClass.status === 'Live' && !isOver
  const present = isOver ? [] : liveClass.presentParticipants

  const endClass = async () => {
    try {
      await liveApi.end(liveClass.id)
      toast.success('Class ended.')
      onChanged()
    } catch (err) {
      toast.error(toApiError(err).message)
    }
  }

  return (
    <li
      className={cn(
        'card flex flex-wrap items-center gap-5 p-5 transition',
        live && 'border-teal-300 ring-2 ring-teal-500/10',
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {live ? (
            <Badge tone="success">
              <span className="relative mr-0.5 flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-white" />
              </span>
              Live now
            </Badge>
          ) : isOver ? (
            <Badge tone="neutral">Ended</Badge>
          ) : (
            <Badge tone="teal">Scheduled</Badge>
          )}
          <span className="text-[12.5px] text-ink-faint">{liveClass.courseTitle}</span>
        </div>

        <h3 className="mt-2 font-display text-[17px] font-semibold leading-snug text-ink">
          {liveClass.title}
        </h3>

        {liveClass.description && (
          <p className="mt-1 line-clamp-2 text-[14px] leading-relaxed text-ink-muted">
            {liveClass.description}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-4 text-[13px] text-ink-faint">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            {zoned(liveClass.scheduledFor)} · {liveClass.durationMinutes} min
            {timeZone && <span className="text-ink-faint"> · {timeZoneLabel(timeZone)}</span>}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Avatar name={liveClass.hostName} src={liveClass.hostAvatarUrl} size="xs" />
            {liveClass.hostName}
            {isHost && <span className="text-teal-700">(you)</span>}
          </span>
        </div>

        {/* Who is already in the room */}
        {present.length > 0 && (
          <div className="mt-3 flex items-center gap-2">
            <div className="flex -space-x-2">
              {present.slice(0, 5).map((participant) => (
                <Avatar
                  key={participant.userId}
                  name={participant.fullName}
                  src={participant.avatarUrl}
                  size="xs"
                  ring
                />
              ))}
            </div>
            <span className="text-[12.5px] text-ink-muted">
              {present.length === 1
                ? `${present[0].fullName} is in the room`
                : `${present.length} people in the room`}
            </span>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {!isOver && (
          <Link to={`/app/live/${liveClass.id}/room`}>
            <Button variant={live ? 'accent' : 'primary'} icon={<Video className="h-4 w-4" />}>
              {live ? 'Join now' : isHost ? 'Open room' : 'Enter lobby'}
            </Button>
          </Link>
        )}
        {isHost && live && (
          <Button variant="danger" onClick={endClass}>
            End
          </Button>
        )}
      </div>
    </li>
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
  const [courses, setCourses] = useState<CourseListItem[]>([])
  const [courseId, setCourseId] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [when, setWhen] = useState('')
  const [durationMinutes, setDurationMinutes] = useState(60)
  const [busy, setBusy] = useState(false)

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
  }, [open])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      await liveApi.schedule({
        courseId,
        title: title.trim(),
        description: description.trim() || undefined,
        scheduledFor: new Date(when).toISOString(),
        durationMinutes,
      })
      toast.success('Class scheduled.')
      onScheduled()
      onClose()
      setTitle('')
      setDescription('')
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
    >
      {courses.length === 0 ? (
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

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={!title.trim() || !courseId}>
              Schedule
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
