import { useEffect, useState } from 'react'
import { ArrowRight, History } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Pagination } from '../../components/ui/Pagination'
import { Skeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { configApi } from '../../api/endpoints'
import { dateTime, relativeTime } from '../../lib/format'
import { cn } from '../../lib/cn'
import type { ConfigArea, ConfigChange } from '../../lib/types'

const PAGE_SIZE = 15

const AREAS: { key: ConfigArea | 'all'; label: string }[] = [
  { key: 'all', label: 'Everything' },
  { key: 'Permission', label: 'Permissions' },
  { key: 'Setting', label: 'Settings' },
  { key: 'PlanPrice', label: 'Plan prices' },
  { key: 'Category', label: 'Categories' },
]

const AREA_LABEL: Record<ConfigArea, string> = {
  Permission: 'Permission',
  Setting: 'Setting',
  PlanPrice: 'Plan price',
  Category: 'Category',
}

/** Append-only history of configuration changes. Read-only by design. */
export function ChangeLogPanel() {
  const [changes, setChanges] = useState<ConfigChange[] | null>(null)
  const [area, setArea] = useState<ConfigArea | 'all'>('all')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)

  useEffect(() => {
    setPage(1)
  }, [area])

  useEffect(() => {
    setChanges(null)
    void configApi
      .changes({ area: area === 'all' ? undefined : area, page, pageSize: PAGE_SIZE })
      .then((result) => {
        setChanges(result.items)
        setTotal(result.total)
      })
      .catch(() => setChanges([]))
  }, [area, page])

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        {AREAS.map((a) => (
          <button
            key={a.key}
            onClick={() => setArea(a.key)}
            aria-pressed={area === a.key}
            className={cn(
              'rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition',
              area === a.key
                ? 'border-teal-600 bg-teal-600 text-white'
                : 'border-line bg-surface text-ink-muted hover:border-teal-300 hover:text-teal-700',
            )}
          >
            {a.label}
          </button>
        ))}
      </div>

      {changes === null ? (
        <div className="space-y-2">
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
      ) : changes.length === 0 ? (
        <EmptyState
          icon={<History className="h-5 w-5" />}
          title="Nothing changed yet"
          description="Every change to permissions, settings, plan prices and categories is recorded here."
        />
      ) : (
        <ol className="card overflow-hidden">
          {changes.map((change) => (
            <li
              key={change.id}
              className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-line px-5 py-3.5 last:border-0"
            >
              <div className="min-w-[200px] flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="neutral">{AREA_LABEL[change.area]}</Badge>
                  <p className="text-[14px] font-medium text-ink">{change.label}</p>
                </div>
                <p className="mt-1 text-[12.5px] text-ink-faint" title={dateTime(change.changedAt)}>
                  {change.changedBy} · {relativeTime(change.changedAt)}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2 text-[13px]">
                <span className="rounded-md bg-sunken px-2 py-0.5 text-ink-muted line-through decoration-ink-faint/50">
                  {change.oldValue ?? '—'}
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-faint" aria-label="changed to" />
                <span className="rounded-md bg-teal-50 px-2 py-0.5 font-medium text-teal-800">
                  {change.newValue}
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}

      <Pagination
        className="mt-5"
        page={page}
        pageCount={Math.max(1, Math.ceil(total / PAGE_SIZE))}
        total={total}
        pageSize={PAGE_SIZE}
        itemLabel="changes"
        onChange={setPage}
      />
    </>
  )
}
