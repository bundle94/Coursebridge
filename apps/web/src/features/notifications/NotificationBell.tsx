import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, ChevronRight, GraduationCap, MessageSquareText, Undo2 } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { Skeleton } from '../../components/ui/Skeleton'
import { notificationsApi } from '../../api/endpoints'
import { relativeTime } from '../../lib/format'
import { cn } from '../../lib/cn'
import type { AppNotification, NotificationList } from '../../lib/types'

/** How often the badge re-checks while the page is open. */
const POLL_MS = 60_000
const PREVIEW = 6

/**
 * The bell and its menu.
 *
 * Polled rather than pushed: the hub this app already runs is scoped to a chat thread or
 * a live class, and standing up a third connection for a number that changes a few times
 * a day would cost more than it saves. A minute late on a review notification is fine.
 */
export function NotificationBell() {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<NotificationList | null>(null)
  const wrap = useRef<HTMLDivElement>(null)

  const load = () => {
    // A failed poll keeps the last figure rather than flashing zero: a badge that clears
    // itself on a dropped request reads as "you have read these".
    void notificationsApi.list(PREVIEW).then(setData).catch(() => undefined)
  }

  useEffect(() => {
    load()
    const timer = setInterval(load, POLL_MS)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const unread = data?.unread ?? 0

  const markAll = async () => {
    // Optimistic: the request is a formality and the reader has already decided.
    setData((prev) =>
      prev ? { ...prev, unread: 0, items: prev.items.map((n) => ({ ...n, isRead: true })) } : prev,
    )
    try {
      await notificationsApi.readAll()
    } finally {
      load()
    }
  }

  const openRow = (notification: AppNotification) => {
    setOpen(false)
    if (notification.isRead) return
    setData((prev) =>
      prev
        ? {
            ...prev,
            unread: Math.max(0, prev.unread - 1),
            items: prev.items.map((n) => (n.id === notification.id ? { ...n, isRead: true } : n)),
          }
        : prev,
    )
    void notificationsApi.read(notification.id).catch(() => undefined)
  }

  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        className={cn(
          'relative rounded-lg p-2 transition hover:bg-sunken',
          open ? 'bg-sunken text-teal-700' : 'text-ink-muted',
        )}
      >
        <Bell className="h-[18px] w-[18px]" />
        {unread > 0 && (
          <span
            className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center
                       rounded-full bg-rose-600 px-1 text-[10px] font-bold tabular-nums text-white"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Notifications"
          className="absolute right-0 top-full z-40 mt-2 w-[380px] overflow-hidden rounded-2xl
                     border border-line bg-surface shadow-lift"
        >
          <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
            <h2 className="font-display text-[17px] font-semibold text-ink">Notifications</h2>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => void markAll()}
                className="text-[13px] font-medium text-teal-700 transition hover:underline"
              >
                Mark all as read
              </button>
            )}
          </div>

          {data === null ? (
            <div className="space-y-3 px-5 pb-4">
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
            </div>
          ) : data.items.length === 0 ? (
            <p className="px-5 pb-6 pt-2 text-[13.5px] leading-relaxed text-ink-muted">
              Nothing yet. Reviews on your courses, and decisions on what you submit, land here.
            </p>
          ) : (
            <ul className="px-2 pb-1">
              {data.items.map((item) => (
                <li key={item.id}>
                  <NotificationRow notification={item} onOpen={() => openRow(item)} />
                </li>
              ))}
            </ul>
          )}

          <Link
            to="/app/notifications"
            onClick={() => setOpen(false)}
            className="flex items-center justify-center gap-1.5 border-t border-line px-5 py-3.5
                       text-[13.5px] font-medium text-teal-700 transition hover:bg-sunken"
          >
            View all notifications
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      )}
    </div>
  )
}

/**
 * One row. A review carries the student's face where they allowed it; everything else
 * gets the icon for its kind, in the same circle, so the column stays a column.
 */
export function NotificationRow({
  notification,
  onOpen,
}: {
  notification: AppNotification
  onOpen: () => void
}) {
  const returned = notification.kind === 'CourseReturned'

  // A course that came back is fixed in the editor, not read on its public page.
  const href = returned
    ? notification.courseId
      ? `/app/studio/courses/${notification.courseId}`
      : null
    : notification.courseSlug
      ? `/app/courses/${notification.courseSlug}`
      : null

  const body = (
    <>
      <span className="shrink-0">
        {notification.actorAvatarUrl ? (
          <Avatar
            name={notification.actorName ?? 'Student'}
            src={notification.actorAvatarUrl}
            size="md"
          />
        ) : (
          <span
            className={cn(
              'flex h-10 w-10 items-center justify-center rounded-full',
              // A course sent back is the one row that is not good news, and the amber
              // is how you tell at a glance without reading it.
              returned
                ? notification.isRead
                  ? 'bg-sunken text-amber-700'
                  : 'bg-amber-100 text-amber-800'
                : notification.isRead
                  ? 'bg-sunken text-ink-muted'
                  : 'bg-teal-100 text-teal-800',
            )}
          >
            {notification.kind === 'CoursePublished' ? (
              <GraduationCap className="h-[18px] w-[18px]" />
            ) : returned ? (
              <Undo2 className="h-[18px] w-[18px]" />
            ) : (
              <MessageSquareText className="h-[18px] w-[18px]" />
            )}
          </span>
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-start gap-2">
          <span className="min-w-0 flex-1 font-display text-[14.5px] font-semibold text-ink">
            {notification.title}
          </span>
          <span className="shrink-0 pt-0.5 text-[12px] text-ink-faint">
            {relativeTime(notification.createdAt)}
          </span>
          {!notification.isRead && (
            <span
              className={cn(
                'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                returned ? 'bg-amber-600' : 'bg-teal-600',
              )}
              aria-label="Unread"
            />
          )}
        </span>
        <span className="mt-0.5 block text-[13.5px] leading-relaxed text-ink-muted">
          {notification.body}
        </span>
      </span>
    </>
  )

  const className = cn(
    'flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition',
    notification.isRead
      ? 'hover:bg-sunken'
      : returned
        ? 'bg-amber-50/80 hover:bg-amber-50'
        : 'bg-teal-50/70 hover:bg-teal-50',
  )

  // One without a target still has to be clickable, because clicking is how it stops
  // being unread.
  return href ? (
    <Link to={href} onClick={onOpen} className={className}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onOpen} className={className}>
      {body}
    </button>
  )
}
