import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Flag, ShieldCheck } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'
import { ConfirmDialog, useConfirm } from '../../components/ui/ConfirmDialog'
import { adminApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { useAdminBadges } from '../../store/adminBadges'
import { relativeTime } from '../../lib/format'
import { cn } from '../../lib/cn'
import type { Report, ReportStatus } from '../../lib/types'

const PAGE_SIZE = 20

const REASON_LABELS: Record<string, string> = {
  Spam: 'Spam',
  Misleading: 'Misleading',
  OffensiveContent: 'Offensive',
  Harassment: 'Harassment',
  Copyright: 'Copyright',
  SexualContent: 'Sexual content',
  Violence: 'Violence',
  Other: 'Something else',
}

const FILTERS: { key: ReportStatus | 'all'; label: string }[] = [
  { key: 'Open', label: 'Open' },
  { key: 'all', label: 'All' },
  { key: 'ActionTaken', label: 'Acted on' },
  { key: 'Dismissed', label: 'Dismissed' },
]

/** Where a report points, when the thing is still reachable. */
function targetLink(report: Report): string | null {
  switch (report.target) {
    case 'Course':
      return `/app/courses/${report.targetId}`
    case 'User':
      return null
    default:
      return null
  }
}

export function ReportsPanel() {
  const [reports, setReports] = useState<Report[] | null>(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState<ReportStatus | 'all'>('Open')
  const [busyId, setBusyId] = useState<string | null>(null)
  const { ask, dialogProps } = useConfirm()
  const refreshBadges = useAdminBadges((state) => state.refresh)

  const load = () => {
    setReports(null)
    void adminApi
      .reports({ status: filter === 'all' ? undefined : filter, page, pageSize: PAGE_SIZE })
      .then((result) => {
        setReports(result.items)
        setTotal(result.total)
      })
      .catch(() => setReports([]))
  }

  useEffect(load, [filter, page])

  const resolve = (report: Report, status: ReportStatus) => {
    const acting = status === 'ActionTaken'

    ask({
      title: acting ? 'Mark as acted on' : 'Dismiss this report',
      message: acting
        ? 'Record what you did, so the next person reading this knows how it was handled.'
        : 'Dismissing says you looked and nothing needs doing. The note is optional.',
      confirmLabel: acting ? 'Acted on' : 'Dismiss',
      // Wider than a plain confirmation: this one asks for a written account of what was
      // done, and a note worth reading later does not fit comfortably in a narrow box.
      size: 'lg',
      input: {
        label: acting ? 'What did you do?' : 'Why?',
        placeholder: acting ? 'Unpublished the course and emailed the creator' : 'Optional',
        required: acting,
      },
      onConfirm: async (note) => {
        setBusyId(report.id)
        try {
          await adminApi.resolveReport(report.id, status, note || undefined)
          toast.success(acting ? 'Marked as acted on.' : 'Dismissed.')
          load()
          // The nav badge counts open reports; this one just stopped being open.
          void refreshBadges()
        } catch (err) {
          toast.error(toApiError(err).message)
        } finally {
          setBusyId(null)
        }
      },
    })
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-end gap-3">
        <div role="group" aria-label="Filter reports" className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => {
                setFilter(f.key)
                setPage(1)
              }}
              aria-pressed={filter === f.key}
              className={cn(
                'rounded-lg px-3 py-1.5 text-[13px] font-medium transition',
                filter === f.key ? 'bg-teal-600 text-white shadow-sm' : 'text-ink-muted hover:bg-sunken',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {reports === null ? (
        <div className="card space-y-3 p-5">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : reports.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-5 w-5" />}
          title={filter === 'Open' ? 'Nothing flagged' : 'Nothing here'}
          description={
            filter === 'Open'
              ? 'No open reports. Anything people flag will land here.'
              : 'No reports with that status.'
          }
        />
      ) : (
        <div className="card overflow-hidden">
          <ul>
            {reports.map((report) => {
              const href = targetLink(report)
              const open = report.status === 'Open'

              return (
                <li key={report.id} className="border-b border-line px-5 py-4 last:border-0">
                  <div className="flex flex-wrap items-start gap-3">
                    <span
                      className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                        open ? 'bg-amber-50 text-amber-700' : 'bg-sunken text-ink-faint',
                      )}
                    >
                      <Flag className="h-4 w-4" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="neutral">{report.target}</Badge>
                        <Badge tone={open ? 'amber' : 'neutral'}>
                          {REASON_LABELS[report.reason] ?? report.reason}
                        </Badge>
                        {report.reportsOnTarget > 1 && (
                          <Badge tone="amber">{report.reportsOnTarget} reports</Badge>
                        )}
                        {!open && (
                          <Badge tone={report.status === 'ActionTaken' ? 'success' : 'neutral'}>
                            {report.status === 'ActionTaken' ? 'Acted on' : 'Dismissed'}
                          </Badge>
                        )}
                      </div>

                      <p className="mt-1 text-[13.5px] font-medium text-ink">
                        {href ? (
                          <Link to={href} className="underline-offset-2 hover:text-teal-700 hover:underline">
                            {report.targetLabel}
                          </Link>
                        ) : (
                          report.targetLabel
                        )}
                      </p>

                      {/* A report with something written on it reads as what it is - a
                          person saying something - so it is laid out as their message.
                          With no comment there is no bubble to draw, and the reporter is
                          just a byline. */}
                      {report.details ? (
                        <div className="mt-2.5 flex gap-2.5">
                          <Avatar
                            name={report.reporterName}
                            src={report.reporterAvatarUrl}
                            size="sm"
                            className="mt-0.5 shrink-0"
                          />

                          <div className="relative min-w-0 flex-1 rounded-2xl bg-sunken px-3.5 py-2.5">
                            {/* The tail, a rotated square tucked behind the bubble's own
                                corner so the two read as one shape. */}
                            <span
                              aria-hidden
                              className="absolute -left-1 top-3.5 h-2.5 w-2.5 rotate-45 bg-sunken"
                            />

                            <p className="relative text-[12.5px] text-ink-faint">
                              <span className="font-semibold text-ink">{report.reporterName}</span>
                              {' · '}
                              {relativeTime(report.createdAt)}
                            </p>
                            <p className="relative mt-1 whitespace-pre-line text-[13.5px] leading-relaxed text-ink">
                              {report.details}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-faint">
                          <Avatar name={report.reporterName} src={report.reporterAvatarUrl} size="sm" />
                          {report.reporterName} · {relativeTime(report.createdAt)}
                        </p>
                      )}

                      {report.resolvedAt && (
                        <p className="mt-2 border-l-2 border-line pl-2.5 text-[12.5px] text-ink-muted">
                          {report.resolvedByName} · {relativeTime(report.resolvedAt)}
                          {report.resolutionNote && ` — ${report.resolutionNote}`}
                        </p>
                      )}
                    </div>

                    {open && (
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          loading={busyId === report.id}
                          onClick={() => resolve(report, 'Dismissed')}
                        >
                          Dismiss
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={busyId === report.id}
                          onClick={() => resolve(report, 'ActionTaken')}
                        >
                          Acted on
                        </Button>
                      </div>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <Pagination
        className="mt-5"
        page={page}
        pageCount={Math.max(1, Math.ceil(total / PAGE_SIZE))}
        total={total}
        pageSize={PAGE_SIZE}
        itemLabel="reports"
        onChange={setPage}
      />

      <ConfirmDialog {...dialogProps} />
    </>
  )
}
