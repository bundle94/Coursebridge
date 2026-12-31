import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '../components/AppShell'
import { PayoutsPanel } from '../features/admin/PayoutsPanel'
import { PayoutHistoryPanel } from '../features/admin/PayoutHistoryPanel'
import { cn } from '../lib/cn'

type Tab = 'balances' | 'history'

const TABS: { key: Tab; label: string }[] = [
  { key: 'balances', label: 'Balances' },
  { key: 'history', label: 'History' },
]

const TAB_KEYS: Tab[] = TABS.map((t) => t.key)

/**
 * What each creator has earned, what they have been sent, and what is still owed.
 *
 * Two readings of one ledger: Balances is the worklist - who to pay next - and History is
 * the record of what was sent. Splitting them keeps the worklist short, since a settled
 * creator drops off it while their payments stay findable here.
 */
export function PayoutsPage() {
  // In the URL so a tab can be linked to and survives a reload.
  const [params, setParams] = useSearchParams()
  const requested = params.get('tab')
  const tab: Tab = TAB_KEYS.includes(requested as Tab) ? (requested as Tab) : 'balances'
  const setTab = (next: Tab) =>
    setParams(next === 'balances' ? {} : { tab: next }, { replace: true })

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Money"
        title="Payouts"
        description="Creator earnings and the transfers recorded against them."
      />

      <div className="mb-3 -mx-1 flex gap-1 overflow-x-auto border-b border-line px-1">
        {TABS.map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            aria-current={tab === item.key ? 'page' : undefined}
            className={cn(
              'shrink-0 border-b-2 px-4 py-2.5 text-[14px] font-medium transition',
              tab === item.key
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-ink-muted hover:border-line hover:text-ink',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'balances' && <PayoutsPanel />}
      {tab === 'history' && <PayoutHistoryPanel />}
    </div>
  )
}
