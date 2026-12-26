import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Radio, RefreshCw, Video } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Avatar } from '../../components/ui/Avatar'
import { Skeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { liveApi } from '../../api/endpoints'
import { toast } from '../../store/toast'
import { useZonedTime } from '../../hooks/useZonedTime'
import { timeZoneLabel } from '../../lib/format'
import type { LiveClass } from '../../lib/types'

/**
 * Every unfinished class on the platform, whoever is hosting it.
 *
 * The Online classes page answers "what am I part of", which for an administrator is always
 * nothing - they host no courses and cannot enrol. This answers the oversight question
 * instead, and is why that link is not in their sidebar.
 */
export function LiveClassesPanel() {
  const [classes, setClasses] = useState<LiveClass[] | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const { timeZone } = useZonedTime()

  const load = async (announce = false) => {
    if (announce) setRefreshing(true)
    try {
      setClasses(await liveApi.all())
      if (announce) toast.success('Up to date.')
    } catch {
      setClasses([])
      if (announce) toast.error('Could not refresh.')
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  // The server already excludes anything finished; this only splits what is left.
  const live = (classes ?? []).filter((c) => c.status === 'Live')
  const upcoming = (classes ?? []).filter((c) => c.status !== 'Live')

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13.5px] text-ink-muted">
          Every class scheduled or running across the platform.
          {timeZone && (
            <span className="text-ink-faint"> Times in {timeZoneLabel(timeZone)}.</span>
          )}
        </p>

        <Button
          variant="secondary"
          size="sm"
          loading={refreshing}
          onClick={() => void load(true)}
          icon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          Refresh
        </Button>
      </div>

      {classes === null ? (
        <div className="card space-y-3 p-5">
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : classes.length === 0 ? (
        <EmptyState
          icon={<Video className="h-5 w-5" />}
          title="Nothing scheduled"
          description="No class on the platform is running or coming up."
        />
      ) : (
        <div className="space-y-6">
          {live.length > 0 && (
            <Section title="Happening now" count={live.length}>
              {live.map((c) => (
                <Row key={c.id} liveClass={c} timeZone={timeZone} />
              ))}
            </Section>
          )}

          {upcoming.length > 0 && (
            <Section title="Coming up" count={upcoming.length}>
              {upcoming.map((c) => (
                <Row key={c.id} liveClass={c} timeZone={timeZone} />
              ))}
            </Section>
          )}
        </div>
      )}
    </>
  )
}

function Section({
  title,
  count,
  children,
}: {
  title: string
  count: number
  children: React.ReactNode
}) {
  return (
    <div>
      <div className="mb-2.5 flex items-center gap-2">
        <h3 className="font-display text-[14px] font-semibold text-ink">{title}</h3>
        <span className="text-[12.5px] text-ink-faint">{count}</span>
      </div>
      <div className="card overflow-hidden">
        <ul>{children}</ul>
      </div>
    </div>
  )
}

function Row({ liveClass, timeZone }: { liveClass: LiveClass; timeZone?: string }) {
  const isLive = liveClass.status === 'Live'
  const present = liveClass.presentParticipants.length

  const start = new Date(liveClass.scheduledFor)
  const zoned = (options: Intl.DateTimeFormatOptions) =>
    start.toLocaleString('en-US', { ...options, ...(timeZone ? { timeZone } : {}) })

  // Split so the chip can stack the clock over the meridiem, as the overview calendar does.
  const [clockPart, meridiem] = zoned({ hour: '2-digit', minute: '2-digit', hour12: true }).split(' ')

  // This list spans many days, unlike the calendar's single-day view, so the date has to
  // stay in the meta line - the chip alone would not say which day.
  const day = zoned({ weekday: 'short', day: 'numeric', month: 'short' })

  return (
    <li className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-3.5 last:border-0">
      <span className="flex h-11 w-12 shrink-0 flex-col items-center justify-center rounded-lg bg-sunken leading-none">
        <span className="text-[12px] font-semibold tabular-nums text-ink">{clockPart}</span>
        <span className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-ink-faint">
          {meridiem}
        </span>
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-[14px] font-medium text-ink">{liveClass.title}</p>
          {isLive ? (
            <Badge tone="amber">
              <Radio className="mr-1 inline h-3 w-3" />
              Live
            </Badge>
          ) : (
            <Badge tone="neutral">Scheduled</Badge>
          )}
        </div>
        <p className="truncate text-[12.5px] text-ink-faint">
          {liveClass.courseTitle} · {day} · {liveClass.durationMinutes} min
          {isLive && ` · ${present} ${present === 1 ? 'person' : 'people'} in the room`}
        </p>
      </div>

      <div className="flex items-center gap-2.5">
        <Avatar name={liveClass.hostName} src={liveClass.hostAvatarUrl} size="md" />
        <span className="hidden text-[12.5px] text-ink-muted sm:inline">{liveClass.hostName}</span>
      </div>

      {/* An admin is admitted to any room - CanAttendAsync lets them past the enrolment
          and plan checks - which is what makes dropping in to look a usable action. */}
      <Link to={`/app/live/${liveClass.id}/room`}>
        <Button variant={isLive ? 'primary' : 'secondary'} size="sm">
          {isLive ? 'Join' : 'Open room'}
        </Button>
      </Link>
    </li>
  )
}
