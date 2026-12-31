import { useCallback, useEffect, useState } from 'react'
import { Receipt } from 'lucide-react'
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
import { money, relativeTime } from '../../lib/format'
import { cn } from '../../lib/cn'
import type { PayoutHistoryEntry, PayoutStatus } from '../../lib/types'

const PAGE_SIZE = 20

const FILTERS: { key: PayoutStatus | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'Pending', label: 'In flight' },
  { key: 'Paid', label: 'Paid' },
  { key: 'Failed', label: 'Failed' },
]

/**
 * Every transfer the platform has recorded, across all creators.
 *
 * The balances tab answers "who do we owe"; this one answers "what did we send, and when".
 * They are the same ledger read two ways, which is why a status changed here refreshes the
 * navigation badge - releasing a failed payment puts that creator back in the owed set.
 */
export function PayoutHistoryPanel() {
  const [rows, setRows] = useState<PayoutHistoryEntry[] | null>(null)
  const [total, setTotal] = useState(0)
  const [filter, setFilter] = useState<PayoutStatus | 'all'>('all')
  const [page, setPage] = useState(1)
  const [busyId, setBusyId] = useState<string | null>(null)
  const { ask, dialogProps } = useConfirm()
  const refreshBadges = useAdminBadges((state) => state.refresh)

  const load = useCallback(() => {
    void adminApi
      .payoutLedger({ status: filter === 'all' ? undefined : filter, page, pageSize: PAGE_SIZE })
      .then((result) => {
        setRows(result.items)
        setTotal(result.total)
      })
      .catch(() => setRows([]))
  }, [filter, page])

  useEffect(load, [load])

  const setStatus = (entry: PayoutHistoryEntry, status: PayoutStatus) => {
    const failing = status === 'Failed'
    // Same state either way; the wording follows what actually happened, because
    // "failed" reads oddly against a payment somebody entered by mistake.
    const reversing = failing && entry.status === 'Paid'

    ask({
      title: reversing
        ? 'Reverse this payout'
        : failing ? 'Mark this payout as failed' : 'Confirm this payout landed',
      message: failing
        ? `${money(entry.amount, entry.currency)} goes back onto what ${entry.creatorName} is owed, and they reappear in the balances tab.`
        : `Records ${money(entry.amount, entry.currency)} to ${entry.creatorName} as cleared. What they are owed does not change — a pending payout already counted against it.`,
      confirmLabel: reversing ? 'Reverse' : failing ? 'Mark as failed' : 'Confirm',
      // Wider than a plain confirmation, like the reports one: these explain what happens
      // to the money and then ask for a written reason, and neither reads well in a narrow
      // box. Set for all three wordings so the dialog does not change width between them.
      size: 'lg',
      input: {
        label: 'Note',
        placeholder: reversing ? 'Entered against the wrong creator' : failing ? 'Returned by the bank' : 'Optional',
        required: false,
      },
      onConfirm: async (note) => {
        setBusyId(entry.id)
        try {
          await adminApi.updatePayout(entry.id, { status, note: note || undefined })
          toast.success(reversing ? 'Payout reversed.' : failing ? 'Marked as failed.' : 'Payout confirmed.')
          load()
          // A release or a confirmation can move a creator in or out of the owed set.
          void refreshBadges()
        } catch (err) {
          toast.error(toApiError(err).message)
        } finally {
          setBusyId(null)
        }
      },
    })
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-end gap-3">
        <div
          role="group"
          aria-label="Filter payouts"
          className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1"
        >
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

      {rows === null ? (
        <div className="card space-y-3 p-5">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-5 w-5" />}
          title={filter === 'all' ? 'Nothing paid out yet' : 'Nothing with that status'}
          description={
            filter === 'all'
              ? 'Transfers you record against a creator appear here, with who entered them and when.'
              : 'No payouts are in that state right now.'
          }
        />
      ) : (
        <>
          <div className="card overflow-hidden">
            <ul>
              {rows.map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-3.5 last:border-0"
                >
                  <Avatar name={entry.creatorName} src={entry.creatorAvatarUrl} size="sm" />

                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-[14px] font-medium text-ink">
                      <span className="truncate">{entry.creatorName}</span>
                      <StatusBadge status={entry.status} />
                    </p>
                    <p className="truncate text-[12.5px] text-ink-faint">
                      {/* Recorded, not cleared: a pending row has no paidAt to show. */}
                      {entry.status === 'Paid' && entry.paidAt
                        ? `Cleared ${relativeTime(entry.paidAt)}`
                        : `Recorded ${relativeTime(entry.createdAt)}`}
                      {entry.reference && ` · ${entry.reference}`}
                      {entry.recordedByName && ` · by ${entry.recordedByName}`}
                      {entry.note && ` · ${entry.note}`}
                    </p>
                  </div>

                  <p className="font-display text-[15px] font-semibold tabular-nums text-ink">
                    {money(entry.amount, entry.currency)}
                  </p>

                  {/*
                    A failed row is finished - the money is already back on the balance.
                    Anything else can still be released: an in-flight transfer that bounced,
                    and equally one confirmed by mistake, which would otherwise understate
                    what the creator is owed for good.
                  */}
                  {entry.status !== 'Failed' && (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busyId === entry.id}
                        onClick={() => setStatus(entry, 'Failed')}
                      >
                        {entry.status === 'Paid' ? 'Reverse' : 'Failed'}
                      </Button>
                      {entry.status === 'Pending' && (
                        <Button
                          size="sm"
                          disabled={busyId === entry.id}
                          onClick={() => setStatus(entry, 'Paid')}
                        >
                          Confirm
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <Pagination
            className="mt-3"
            page={page}
            pageCount={pageCount}
            total={total}
            pageSize={PAGE_SIZE}
            itemLabel="payouts"
            onChange={setPage}
          />
        </>
      )}

      <ConfirmDialog {...dialogProps} />
    </>
  )
}

function StatusBadge({ status }: { status: PayoutStatus }) {
  if (status === 'Paid') return <Badge tone="teal">Paid</Badge>
  if (status === 'Pending') return <Badge tone="amber">In flight</Badge>
  return <Badge tone="muted">Failed</Badge>
}
