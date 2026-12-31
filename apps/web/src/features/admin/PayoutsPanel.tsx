import { useCallback, useEffect, useState } from 'react'
import { Coins, HandCoins, Receipt, Send, Wallet } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { Input, Textarea } from '../../components/ui/Field'
import { Switch } from '../../components/ui/Switch'
import { Skeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { adminApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { useAdminBadges } from '../../store/adminBadges'
import { money, relativeTime } from '../../lib/format'
import type { CreatorPayout, PayoutRecord, PayoutSummary } from '../../lib/types'

/**
 * What the platform owes each creator, and what it has already sent.
 *
 * Earnings come from the snapshot taken when the sale happened - AmountPaid, PlatformFee
 * and CreatorEarnings are written onto the enrolment row and never recomputed. Deriving
 * them from today's commission rate instead would silently rewrite what a creator earned
 * every time an administrator edited that rate.
 *
 * Payments are a separate ledger, and outstanding is the difference. There is still no
 * payment provider: recording a payout here says "I sent this by other means", which is
 * why it asks for a bank reference rather than offering to transfer anything.
 */
export function PayoutsPanel() {
  const [data, setData] = useState<PayoutSummary | null>(null)
  const [paying, setPaying] = useState<CreatorPayout | null>(null)
  const refreshBadges = useAdminBadges((state) => state.refresh)

  const load = useCallback(() => {
    void adminApi.payouts().then(setData).catch(() => setData(null))
  }, [])

  useEffect(load, [load])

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
      <div className="grid gap-4 sm:grid-cols-4">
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
          icon={<Send className="h-4 w-4" />}
          label="Paid out"
          value={money(data.totalPaidOut, currency)}
          hint="Sent, or in flight"
        />
        <Tile
          icon={<HandCoins className="h-4 w-4" />}
          label="Outstanding"
          value={money(data.totalOutstanding, currency)}
          hint={
            data.awaitingPayout === 0
              ? 'Everyone is settled'
              : `${data.awaitingPayout} ${data.awaitingPayout === 1 ? 'creator' : 'creators'} awaiting payment`
          }
        />
      </div>

      {/* The platform still sends no money itself, and saying so avoids a nasty misreading. */}
      <p className="mt-4 rounded-xl border border-line bg-sunken/60 px-4 py-3 text-[13px] leading-relaxed text-ink-muted">
        There is no payment provider wired up, so nothing here moves money. Recording a payout{' '}
        <strong className="font-medium text-ink">logs a transfer you made elsewhere</strong> and
        subtracts it from what the creator is owed.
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
                    <p className="flex items-center gap-2 truncate text-[14px] font-medium text-ink">
                      {creator.fullName}
                      {creator.inFlight > 0 && (
                        <Badge tone="amber">{money(creator.inFlight, currency)} in flight</Badge>
                      )}
                      {creator.outstanding === 0 && creator.inFlight === 0 && (
                        <Badge tone="muted">Settled</Badge>
                      )}
                    </p>
                    <p className="truncate text-[12.5px] text-ink-faint">
                      {creator.email} · {creator.paidEnrolments}{' '}
                      {creator.paidEnrolments === 1 ? 'sale' : 'sales'}
                      {creator.lastSaleAt && ` · last sale ${relativeTime(creator.lastSaleAt)}`}
                      {creator.lastPaidAt && ` · last paid ${relativeTime(creator.lastPaidAt)}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-6 tabular-nums">
                    <Figure label="Earned" value={money(creator.earnings, currency)} muted />
                    <Figure label="Paid" value={money(creator.paidOut, currency)} muted />
                    <Figure label="Outstanding" value={money(creator.outstanding, currency)} />
                  </div>

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPaying(creator)}
                    disabled={creator.outstanding === 0}
                  >
                    Record payout
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <RecordPayoutModal
        creator={paying}
        currency={currency}
        onClose={() => setPaying(null)}
        onSaved={() => {
          setPaying(null)
          load()
          // The badge counts creators still owed money; this one may have just left that set.
          void refreshBadges()
        }}
      />
    </>
  )
}

/**
 * Records a transfer against one creator.
 *
 * The amount is editable and defaults to the full outstanding balance rather than being
 * fixed to it, because part payments happen and because the balance can move between this
 * screen loading and the button being pressed.
 */
function RecordPayoutModal({
  creator,
  currency,
  onClose,
  onSaved,
}: {
  creator: CreatorPayout | null
  currency: string
  onClose: () => void
  onSaved: () => void
}) {
  // Keyed on the creator so reopening for somebody else resets the form, without an effect
  // that would blank what is being typed on every unrelated render.
  const [form, setForm] = useState<{ key: string; amount: string; reference: string; note: string; paid: boolean }>(
    { key: '', amount: '', reference: '', note: '', paid: true },
  )
  const [saving, setSaving] = useState(false)
  const [history, setHistory] = useState<PayoutRecord[]>([])

  const key = creator?.creatorId ?? ''
  const current = form.key === key
    ? form
    : { key, amount: creator ? creator.outstanding.toFixed(2) : '', reference: '', note: '', paid: true }

  useEffect(() => {
    if (!creator) return
    void adminApi.payoutHistory(creator.creatorId).then(setHistory).catch(() => setHistory([]))
  }, [creator])

  if (!creator) return <Modal open={false} onClose={onClose} title=""><span /></Modal>

  const amount = Number(current.amount)
  const invalid = !Number.isFinite(amount) || amount <= 0
  const overpaying = amount > creator.outstanding

  const save = async () => {
    setSaving(true)
    try {
      await adminApi.recordPayout(creator.creatorId, {
        amount,
        reference: current.reference.trim() || undefined,
        note: current.note.trim() || undefined,
        alreadyPaid: current.paid,
      })
      toast.success(
        current.paid
          ? `${money(amount, currency)} recorded as paid to ${creator.fullName}.`
          : `${money(amount, currency)} marked as in flight to ${creator.fullName}.`,
      )
      onSaved()
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Pay ${creator.fullName}`}
      description={`${money(creator.outstanding, currency)} outstanding of ${money(creator.earnings, currency)} earned.`}
      size="lg"
    >
      <div className="space-y-3">
        <Input
          label={`Amount (${currency})`}
          type="number"
          step="0.01"
          min="0"
          value={current.amount}
          onChange={(e) => setForm({ ...current, amount: e.target.value })}
          error={overpaying ? 'More than this creator is owed.' : null}
          hint={overpaying ? undefined : 'Defaults to the full outstanding balance.'}
        />

        <Input
          label="Reference"
          placeholder="Bank or provider reference"
          value={current.reference}
          onChange={(e) => setForm({ ...current, reference: e.target.value })}
          hint="So this row can be matched against a statement later."
        />

        <Textarea
          label="Note"
          rows={2}
          placeholder="Optional"
          value={current.note}
          onChange={(e) => setForm({ ...current, note: e.target.value })}
        />

        <Switch
          label="The money has already landed"
          description="Leave off for a transfer still clearing — it counts against the balance either way, and you can confirm it later."
          checked={current.paid}
          onChange={(next) => setForm({ ...current, paid: next })}
        />

        {history.length > 0 && (
          <div className="rounded-xl border border-line bg-sunken/50 px-4 py-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
              Previous payouts
            </p>
            <ul className="space-y-1.5">
              {history.slice(0, 5).map((record) => (
                <li key={record.id} className="flex items-center gap-2 text-[13px]">
                  <span className="font-medium tabular-nums text-ink">
                    {money(record.amount, record.currency)}
                  </span>
                  <Badge tone={record.status === 'Paid' ? 'teal' : record.status === 'Pending' ? 'amber' : 'muted'}>
                    {record.status === 'Pending' ? 'In flight' : record.status}
                  </Badge>
                  <span className="truncate text-ink-faint">
                    {relativeTime(record.paidAt ?? record.createdAt)}
                    {record.reference && ` · ${record.reference}`}
                    {record.recordedByName && ` · ${record.recordedByName}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={invalid || overpaying} loading={saving}>
            Record payout
          </Button>
        </div>
      </div>
    </Modal>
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
