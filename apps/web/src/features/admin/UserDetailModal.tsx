import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, GraduationCap, MessageSquare, Star } from 'lucide-react'
import { Modal } from '../../components/ui/Modal'
import { Avatar } from '../../components/ui/Avatar'
import { Badge, TierBadge } from '../../components/ui/Badge'
import { Progress } from '../../components/ui/Progress'
import { Skeleton } from '../../components/ui/Skeleton'
import { adminApi } from '../../api/endpoints'
import { money, relativeTime } from '../../lib/format'
import { useZonedTime } from '../../hooks/useZonedTime'
import type { AdminUserDetail } from '../../lib/types'

/**
 * One account at a glance, for the moment somebody writes in.
 *
 * Read-only on purpose: the actions an administrator can take on a person - deactivate,
 * change tier - already live on the Users list, and duplicating them here would mean two
 * places to keep honest.
 */
export function UserDetailModal({
  userId,
  onClose,
}: {
  userId: string | null
  onClose: () => void
}) {
  const [user, setUser] = useState<AdminUserDetail | null>(null)
  const { format: zoned } = useZonedTime()

  useEffect(() => {
    if (!userId) return

    let active = true
    setUser(null)
    void adminApi
      .userDetail(userId)
      .then((d) => active && setUser(d))
      .catch(() => active && setUser(null))

    return () => {
      active = false
    }
  }, [userId])

  return (
    <Modal open={!!userId} onClose={onClose} size="lg" title={user?.fullName ?? 'Account'}>
      {!user ? (
        <div className="space-y-3">
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : (
        <div className="max-h-[60vh] space-y-6 overflow-y-auto pr-1">
          {/* Who */}
          <div className="flex flex-wrap items-start gap-4">
            <Avatar name={user.fullName} src={user.avatarUrl} size="lg" />
            <div className="min-w-0 flex-1">
              {/* The name is already the dialog's title; repeating it here just reads twice. */}
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral">{user.role}</Badge>
                <TierBadge tier={user.tier} />
                {!user.isActive && <Badge tone="amber">Deactivated</Badge>}
                {!user.emailVerified && <Badge tone="amber">Email unverified</Badge>}
              </div>
              <p className="mt-1 break-words text-[13px] text-ink-muted">{user.email}</p>
              <p className="mt-0.5 text-[12.5px] text-ink-faint">
                {user.phoneNumber && `${user.phoneNumber} · `}
                {user.countryCode && `${user.countryCode} · `}
                joined {zoned(user.createdAt)}
                {user.lastLoginAt && ` · last seen ${relativeTime(user.lastLoginAt)}`}
              </p>
            </div>
          </div>

          {/* Shape of their usage */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat icon={<BookOpen className="h-3.5 w-3.5" />} label="Enrolled" value={String(user.enrolments.length)} />
            <Stat icon={<GraduationCap className="h-3.5 w-3.5" />} label="Authored" value={String(user.authoredCourses.length)} />
            <Stat icon={<Star className="h-3.5 w-3.5" />} label="Reviews" value={String(user.reviewsWritten)} />
            <Stat icon={<MessageSquare className="h-3.5 w-3.5" />} label="Threads" value={String(user.threadCount)} />
          </div>

          {user.totalPaid > 0 && (
            <p className="rounded-xl border border-line bg-sunken/60 px-4 py-2.5 text-[13px] text-ink-muted">
              Paid <strong className="font-medium text-ink">{money(user.totalPaid, user.currency)}</strong> in total.
            </p>
          )}

          {user.enrolments.length > 0 && (
            <Section title="Enrolled in">
              {user.enrolments.map((e) => (
                <li key={e.courseId} className="flex flex-wrap items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/app/courses/${e.courseId}`}
                      className="truncate text-[13.5px] font-medium text-ink underline-offset-2 hover:text-teal-700 hover:underline"
                    >
                      {e.courseTitle}
                    </Link>
                    <p className="text-[12px] text-ink-faint">
                      {zoned(e.enrolledAt)}
                      {e.amountPaid > 0 && ` · ${money(e.amountPaid, user.currency)}`}
                    </p>
                  </div>
                  <div className="w-28 shrink-0">
                    <Progress value={e.percentComplete} showLabel />
                  </div>
                </li>
              ))}
            </Section>
          )}

          {user.authoredCourses.length > 0 && (
            <Section title="Courses they wrote">
              {user.authoredCourses.map((c) => (
                <li key={c.courseId} className="flex flex-wrap items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/app/courses/${c.courseId}`}
                      className="truncate text-[13.5px] font-medium text-ink underline-offset-2 hover:text-teal-700 hover:underline"
                    >
                      {c.title}
                    </Link>
                    <p className="text-[12px] text-ink-faint">
                      {c.enrolments} {c.enrolments === 1 ? 'enrolment' : 'enrolments'}
                    </p>
                  </div>
                  {c.isPublished ? <Badge tone="success">Published</Badge> : <Badge tone="amber">Draft</Badge>}
                  <span className="w-20 text-right text-[13px] tabular-nums text-ink-muted">
                    {money(c.earnings, user.currency)}
                  </span>
                </li>
              ))}
            </Section>
          )}
        </div>
      )}
    </Modal>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-1 font-display text-[13.5px] font-semibold text-ink">{title}</h3>
      <ul className="divide-y divide-line">{children}</ul>
    </div>
  )
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-ink-faint">
        {icon}
        <span className="text-[11px] font-medium uppercase tracking-wide">{label}</span>
      </div>
      <p className="mt-1 font-display text-[18px] font-semibold leading-none text-ink">{value}</p>
    </div>
  )
}
