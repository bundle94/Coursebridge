import { useEffect, useState } from 'react'
import { Bell } from 'lucide-react'
import { PageHeader } from '../components/AppShell'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { Skeleton } from '../components/ui/Skeleton'
import { Pagination } from '../components/ui/Pagination'
import { NotificationRow } from '../features/notifications/NotificationBell'
import { notificationsApi } from '../api/endpoints'
import type { NotificationList } from '../lib/types'

const PAGE_SIZE = 15

/** The whole history, where the bell menu only shows the newest few. */
export function NotificationsPage() {
  const [page, setPage] = useState(1)
  const [data, setData] = useState<NotificationList | null>(null)

  const load = (which: number) => {
    setData(null)
    void notificationsApi
      .list(PAGE_SIZE, (which - 1) * PAGE_SIZE)
      .then(setData)
      .catch(() => setData({ items: [], unread: 0, total: 0 }))
  }

  useEffect(() => {
    load(page)
  }, [page])

  const markAll = async () => {
    try {
      await notificationsApi.readAll()
    } finally {
      load(page)
    }
  }

  const markOne = (id: string) => {
    setData((prev) =>
      prev
        ? {
            ...prev,
            unread: Math.max(0, prev.unread - 1),
            items: prev.items.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
          }
        : prev,
    )
    void notificationsApi.read(id).catch(() => undefined)
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Notifications"
        description="Reviews on your courses, and decisions on what you have submitted."
        actions={
          data && data.unread > 0 ? (
            <Button variant="secondary" onClick={() => void markAll()}>
              Mark all as read
            </Button>
          ) : undefined
        }
      />

      {data === null ? (
        <div className="card space-y-3 p-4">
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5" />}
          title="Nothing yet"
          description="When a student reviews one of your courses, or an administrator approves one, it appears here."
        />
      ) : (
        <ul className="card divide-y divide-line p-2">
          {data.items.map((item) => (
            <li key={item.id}>
              <NotificationRow
                notification={item}
                onOpen={() => !item.isRead && markOne(item.id)}
              />
            </li>
          ))}
        </ul>
      )}

      <Pagination
        className="mt-4"
        page={page}
        pageCount={Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE))}
        total={data?.total}
        pageSize={PAGE_SIZE}
        itemLabel="notifications"
        onChange={setPage}
      />
    </div>
  )
}
