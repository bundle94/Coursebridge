import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, CreditCard, Search } from 'lucide-react'
import { PageHeader } from '../components/AppShell'
import { Avatar } from '../components/ui/Avatar'
import { Badge } from '../components/ui/Badge'
import { Skeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/ui/EmptyState'
import { Pagination } from '../components/ui/Pagination'
import { adminApi } from '../api/endpoints'
import { toast } from '../store/toast'
import { money, shortDate } from '../lib/format'
import type { PaymentLogEntry } from '../lib/types'

const PAGE_SIZE = 20

/** Stripe references run to ~66 characters, which would dominate the row. */
const REFERENCE_MAX = 20

/**
 * Successful payments taken through Stripe.
 *
 * Read-only on purpose. Every row here corresponds to money that has already moved and an
 * enrolment that has already been granted, so there is nothing on this screen it would be
 * safe to edit - a refund or a correction belongs in Stripe, where the money actually is.
 *
 * Rows come from enrolments carrying a Stripe reference rather than from Stripe directly:
 * that way a row means somebody genuinely got access, not merely that a charge was
 * attempted. The reference is shown in full because it is what you search Stripe with.
 */
export function PaymentsPage() {
  const [rows, setRows] = useState<PaymentLogEntry[] | null>(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  // Separate from `query` so a keystroke does not fire a request; see the debounce below.
  const [search, setSearch] = useState('')

  useEffect(() => {
    const id = window.setTimeout(() => {
      setSearch(query.trim())
      setPage(1)
    }, 300)
    return () => window.clearTimeout(id)
  }, [query])

  const load = useCallback(() => {
    void adminApi
      .payments({ q: search || undefined, page, pageSize: PAGE_SIZE })
      .then((result) => {
        setRows(result.items)
        setTotal(result.total)
      })
      .catch(() => setRows([]))
  }, [search, page])

  useEffect(load, [load])

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Money"
        title="Payments"
        description="Successful transactions taken through Stripe."
      />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-ink-faint">
          {total === 0 ? 'No transactions' : `${total} ${total === 1 ? 'transaction' : 'transactions'}`}
        </p>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Reference, name, email, course or code"
            aria-label="Search transactions"
            className="field w-full pl-9 sm:w-80"
          />
        </div>
      </div>

      {rows === null ? (
        <div className="card space-y-3 p-5">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<CreditCard className="h-5 w-5" />}
          title={search ? 'Nothing matches that' : 'No payments yet'}
          description={
            search
              ? 'No transaction matches that reference, person, course or discount code.'
              : 'Once somebody buys a course, the transaction appears here with its Stripe reference.'
          }
        />
      ) : (
        <>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[880px] text-left">
              <thead>
                <tr className="border-b border-line bg-canvas">
                  {['Reference', 'Date', 'Paid by', 'Course', 'Discount', 'Amount'].map((h) => (
                    <th
                      key={h}
                      className="whitespace-nowrap px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-faint"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.reference} className="border-b border-line last:border-0">
                    <td className="px-4 py-3">
                      <ReferenceCell reference={row.reference} />
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 text-[13.5px] text-ink-muted">
                      {shortDate(row.paidAt)}
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={row.payerName} src={row.payerAvatarUrl} size="xs" />
                        <div className="min-w-0">
                          <p className="truncate text-[13.5px] font-medium text-ink">{row.payerName}</p>
                          <p className="truncate text-[12px] text-ink-faint">{row.payerEmail}</p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <Link
                        to={`/app/courses/${row.courseId}`}
                        className="text-[13.5px] text-ink hover:text-teal-700 hover:underline"
                      >
                        {row.courseTitle}
                      </Link>
                    </td>

                    {/*
                      Its own column rather than a badge beside the total: a code is the
                      thing you scan this log for when checking how a campaign was used,
                      and that only works if the codes line up down the page.
                    */}
                    <td className="whitespace-nowrap px-4 py-3">
                      {row.discountCodeUsed || row.discountAmount > 0 ? (
                        <div className="flex items-center gap-2">
                          {row.discountCodeUsed && (
                            <Badge tone="teal" className="font-mono">{row.discountCodeUsed}</Badge>
                          )}
                          {row.discountAmount > 0 && (
                            <span className="text-[13px] tabular-nums text-ink-muted">
                              −{money(row.discountAmount, row.currency)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[13px] text-ink-faint" aria-label="No discount">—</span>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="text-[13.5px] font-semibold tabular-nums text-ink">
                        {money(row.amount, row.currency)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            className="mt-3"
            page={page}
            pageCount={pageCount}
            total={total}
            pageSize={PAGE_SIZE}
            itemLabel="transactions"
            onChange={setPage}
          />
        </>
      )}
    </div>
  )
}

/**
 * A Stripe reference, shortened, with a button to copy the whole thing.
 *
 * Truncated because the full value is ~66 characters and would crowd out every other
 * column, but never shortened in what gets copied - a partial reference is useless, since
 * the only reason to copy one is to paste it into Stripe and find the payment.
 */
function ReferenceCell({ reference }: { reference: string }) {
  const [copied, setCopied] = useState(false)

  // Reverts the tick on its own, and cancels cleanly if the row unmounts or is copied
  // again before the timer runs out.
  useEffect(() => {
    if (!copied) return
    const id = window.setTimeout(() => setCopied(false), 1600)
    return () => window.clearTimeout(id)
  }, [copied])

  const copy = async () => {
    if (await copyText(reference)) setCopied(true)
    // Saying so beats a button that silently does nothing.
    else toast.error('Could not copy. Select the reference and copy it manually.')
  }

  const shortened =
    reference.length > REFERENCE_MAX ? `${reference.slice(0, REFERENCE_MAX)}...` : reference

  return (
    <div className="flex items-center gap-1.5">
      {/* The full value stays available on hover, so reading one needs no clipboard. */}
      <span className="font-mono text-[12px] text-ink-muted" title={reference}>
        {shortened}
      </span>

      <button
        type="button"
        onClick={() => void copy()}
        aria-label={copied ? 'Reference copied' : `Copy reference ${reference}`}
        className="shrink-0 rounded-md p-1 text-ink-faint transition hover:bg-sunken hover:text-ink
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-teal-600" aria-hidden />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden />
        )}
      </button>
    </div>
  )
}

/**
 * Copies text to the clipboard, falling back to the legacy selection trick.
 *
 * navigator.clipboard is unavailable on insecure origins - a plain-HTTP LAN address used
 * to test on a phone, say - and can be refused even on a secure one. The old
 * execCommand path still works in several of those cases, so it is worth trying before
 * telling somebody to copy sixty characters by hand.
 */
async function copyText(text: string): Promise<boolean> {
  try {
    if (window.isSecureContext && navigator.clipboard) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall through rather than give up: the legacy path may still succeed.
  }

  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    // Out of sight and out of the layout, but still selectable.
    area.style.position = 'fixed'
    area.style.top = '-1000px'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const copied = document.execCommand('copy')
    document.body.removeChild(area)
    return copied
  } catch {
    return false
  }
}
