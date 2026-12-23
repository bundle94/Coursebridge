import { useEffect, useState } from 'react'
import { Coins, HandCoins, Receipt, Wallet } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { Skeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { adminApi } from '../../api/endpoints'
import { money, relativeTime } from '../../lib/format'
import type { PayoutSummary } from '../../lib/types'

/**
 * What the platform owes each creator.
 *
 * Every figure comes from the snapshot taken when the sale happened - AmountPaid,
 * PlatformFee and CreatorEarnings are written onto the enrolment row and never recomputed.
 * Deriving them from today's commission rate instead would silently rewrite what a creator
 * earned every time an administrator edited that rate.
 */
export function PayoutsPanel() {
  const [data, setData] = useState<PayoutSummary | null>(null)

  useEffect(() => {
    void adminApi.payouts().then(setData).catch(() => setData(null))
  }, [])

  if (!data) {
    return (
      <div className="card space-y-3 p-5">
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    )
  }

  const { currency } = data

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Tile
          icon={<Receipt className="h-4 w-4" />}
          label="Gross sales"
          value={money(data.grossSales, currency)}
          hint={`${data.paidEnrolments} paid ${data.paidEnrolments === 1 ? 'enrolment' : 'enrolments'}`}
        />
        <Tile
          icon={<Coins className="h-4 w-4" />}
          label="Platform kept"
          value={money(data.platformFee, currency)}
          hint="Commission, as charged at the time"
        />
        <Tile
          icon={<HandCoins className="h-4 w-4" />}
          label="Owed to creators"
          value={money(data.creatorEarnings, currency)}
          hint="Earned, not yet paid out"
        />
      </div>

      {/* Earnings are not payments, and saying so avoids a nasty misreading. */}
      <p className="mt-4 rounded-xl border border-line bg-sunken/60 px-4 py-3 text-[13px] leading-relaxed text-ink-muted">
        These are <strong className="font-medium text-ink">earnings, not payments</strong>.
        Nothing here records money actually sent — there is no payment provider wired up yet,
        so treat this as what would be owed if you settled today.
      </p>

      {data.creators.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={<Wallet className="h-5 w-5" />}
            title="No paid sales yet"
            description="Once somebody buys a course, what they paid and what the creator earned appears here."
          />
        </div>
      ) : (
        <div className="mt-6">
          <h3 className="mb-2.5 font-display text-[14px] font-semibold text-ink">By creator</h3>
          <div className="card overflow-hidden">
            <ul>
              {data.creators.map((creator) => (
                <li
                  key={creator.creatorId}
                  className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-3.5 last:border-0"
                >
                  <Avatar name={creator.fullName} src={creator.avatarUrl} size="sm" />

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium text-ink">{creator.fullName}</p>
                    <p className="truncate text-[12.5px] text-ink-faint">
                      {creator.email} · {creator.paidEnrolments}{' '}
                      {creator.paidEnrolments === 1 ? 'sale' : 'sales'}
                      {creator.lastSaleAt && ` · last ${relativeTime(creator.lastSaleAt)}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-6 tabular-nums">
                    <Figure label="Gross" value={money(creator.grossSales, currency)} muted />
                    <Figure label="Fee" value={money(creator.platformFee, currency)} muted />
                    <Figure label="Owed" value={money(creator.earnings, currency)} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  )
}

function Tile({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode
  label: string
  value: string
  hint: string
}) {
  return (
    <div className="card p-5">
      <div className="flex items-center gap-2 text-ink-faint">
        {icon}
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em]">{label}</span>
      </div>
      <p className="mt-2 font-display text-[26px] font-semibold leading-none text-ink">{value}</p>
      <p className="mt-2 text-[12.5px] text-ink-faint">{hint}</p>
    </div>
  )
}

function Figure({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="text-right">
      <p className="text-[11px] uppercase tracking-wide text-ink-faint">{label}</p>
      <p className={muted ? 'text-[13px] text-ink-muted' : 'text-[14px] font-semibold text-ink'}>
        {value}
      </p>
    </div>
  )
}
