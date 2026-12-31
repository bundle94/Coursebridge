import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, BadgeCheck, CircleAlert, Clock, PlayCircle, Tag } from 'lucide-react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Skeleton } from '../../components/ui/Skeleton'
import { enrollmentsApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { duration, money } from '../../lib/format'
import { resolveMedia } from '../../lib/media'
import { cn } from '../../lib/cn'
import type { EnrolmentQuote } from '../../lib/types'

const EASE = [0.22, 1, 0.36, 1] as const

/**
 * What you are about to buy, and the chance to knock something off it.
 *
 * The price shown here is always the server's answer, never arithmetic done in the
 * browser: the same evaluator produces this quote and the charge, so the figure on
 * screen is the figure that gets billed. Applying a code redeems nothing - a student can
 * try three codes without using any of them up.
 */
export function EnrolModal({
  courseId,
  open,
  onClose,
  onEnrolled,
}: {
  courseId: string
  open: boolean
  onClose: () => void
  /** Handed the code that was accepted, so the caller can start checkout with it. */
  onEnrolled: (code: string | null) => Promise<void> | void
}) {
  // Keyed on the course, so a reopened modal never shows the last one's price.
  const [loaded, setLoaded] = useState<{ courseId: string; quote: EnrolmentQuote | null } | null>(null)
  const [draft, setDraft] = useState('')
  const [applying, setApplying] = useState(false)
  const [enrolling, setEnrolling] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const quote = loaded?.courseId === courseId ? loaded.quote : null

  useEffect(() => {
    if (!open) return
    let active = true

    void enrollmentsApi
      .quote(courseId)
      // The draft and the error belong to the quote that replaced them, so they are
      // cleared alongside it rather than blanked separately before the request.
      .then((q) => {
        if (!active) return
        setLoaded({ courseId, quote: q })
        setDraft('')
        setError(null)
      })
      .catch(() => active && setLoaded({ courseId, quote: null }))

    return () => {
      active = false
    }
  }, [open, courseId])

  const applyCode = async () => {
    const code = draft.trim()
    if (!code) return

    setApplying(true)
    setError(null)
    try {
      const next = await enrollmentsApi.quote(courseId, code)
      setLoaded({ courseId, quote: next })
      // The server's refusal reads better than anything invented here.
      if (next.codeError) setError(next.codeError)
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setApplying(false)
    }
  }

  const clearCode = async () => {
    setDraft('')
    setError(null)
    const next = await enrollmentsApi.quote(courseId)
    setLoaded({ courseId, quote: next })
    inputRef.current?.focus()
  }

  const confirm = async () => {
    setEnrolling(true)
    try {
      await onEnrolled(quote?.appliedCode ?? null)
    } finally {
      setEnrolling(false)
    }
  }

  const applied = Boolean(quote?.appliedCode)

  return (
    <Modal
      open={open}
      onClose={() => !enrolling && onClose()}
      size="lg"
      title="Order summary"
      description="Check what you are enrolling in before you confirm."
    >
      {quote === null ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
      ) : (
        <div className="space-y-5">
          {/* What you are buying */}
          <div className="flex gap-4">
            <span className="h-20 w-28 shrink-0 overflow-hidden rounded-xl bg-sunken">
              {quote.thumbnailUrl ? (
                <img
                  src={resolveMedia(quote.thumbnailUrl)}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
                  {quote.category.slice(0, 3)}
                </span>
              )}
            </span>

            <div className="min-w-0 flex-1">
              <Badge tone="neutral">{quote.category}</Badge>
              <h3 className="mt-1.5 font-display text-[17px] font-semibold leading-snug text-ink">
                {quote.title}
              </h3>
              {quote.summary && (
                <p className="mt-1 line-clamp-2 text-[13.5px] text-ink-muted">{quote.summary}</p>
              )}
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[12.5px] text-ink-faint">
                <span>{quote.creator.fullName}</span>
                <span className="inline-flex items-center gap-1">
                  <PlayCircle className="h-3.5 w-3.5" />
                  {quote.lessonCount} lessons
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  {duration(quote.totalDurationSeconds)}
                </span>
              </div>
            </div>
          </div>

          {/* Discount code - paid courses only; there is nothing to take off a free one */}
          {!quote.isFree && (
            <div className="border-t border-line pt-4">
              <label htmlFor="discount-code" className="label">
                Discount or student code
              </label>

              <div className="flex gap-2">
                <input
                  id="discount-code"
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void applyCode()
                    }
                  }}
                  disabled={applied}
                  placeholder="Enter your discount/student code"
                  className="field flex-1 uppercase placeholder:normal-case disabled:opacity-60"
                />
                {/* size="field" so the button matches the input beside it. */}
                {applied ? (
                  <Button type="button" variant="secondary" size="field" onClick={() => void clearCode()}>
                    Remove
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    size="field"
                    loading={applying}
                    disabled={!draft.trim()}
                    onClick={() => void applyCode()}
                  >
                    Apply
                  </Button>
                )}
              </div>

              <AnimatePresence initial={false} mode="wait">
                {applied ? (
                  <motion.p
                    key="ok"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2, ease: EASE }}
                    className="mt-2 flex items-center gap-1.5 text-[13px] font-medium text-teal-700"
                  >
                    <BadgeCheck className="h-4 w-4 shrink-0" />
                    {quote.discountLabel ?? 'Code applied'} — {quote.appliedCode}
                  </motion.p>
                ) : error ? (
                  <motion.p
                    key="err"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2, ease: EASE }}
                    className="mt-2 flex items-center gap-1.5 text-[13px] text-amber-700"
                  >
                    <CircleAlert className="h-4 w-4 shrink-0" />
                    {error}
                  </motion.p>
                ) : null}
              </AnimatePresence>

              {/*
                Sits under the field rather than beside the total: it is about the code,
                and a reader only looks for the small print while deciding whether to
                enter one.
              */}
              <p className="mt-2 text-[12.5px] leading-relaxed text-ink-faint">
                One code per enrolment. Codes are case-insensitive and may expire, be
                limited in number, or apply only to selected courses.{' '}
                <span className="font-medium text-ink-muted">Terms and conditions apply.</span>
              </p>
            </div>
          )}

          {/* The total */}
          <div className="border-t border-line pt-4">
            <AnimatePresence initial={false}>
              {quote.discountAmount > 0 && (
                <motion.div
                  key="saving"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.24, ease: EASE }}
                  className="overflow-hidden"
                >
                  <div className="flex items-baseline justify-between pb-2 text-[13.5px]">
                    <span className="inline-flex items-center gap-1.5 text-teal-700">
                      <Tag className="h-3.5 w-3.5" />
                      Discount
                    </span>
                    <span className="font-medium tabular-nums text-teal-700">
                      −{money(quote.discountAmount, quote.currency)}
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex items-baseline justify-between gap-4">
              <span className="font-display text-[17px] font-semibold text-ink">Total</span>

              <span className="flex items-baseline gap-2.5">
                {/* The old price stays on screen, struck through, so the saving is
                    visible rather than merely claimed. */}
                <AnimatePresence initial={false}>
                  {quote.discountAmount > 0 && (
                    <motion.span
                      key="was"
                      initial={{ opacity: 0, x: 8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 8 }}
                      transition={{ duration: 0.24, ease: EASE }}
                      className="text-[15px] tabular-nums text-ink-faint line-through"
                    >
                      {money(quote.price, quote.currency)}
                    </motion.span>
                  )}
                </AnimatePresence>

                <motion.span
                  // Keyed on the figure, so the new total springs in rather than
                  // silently swapping underneath the reader.
                  key={quote.total}
                  initial={{ scale: 0.88, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 22 }}
                  className={cn(
                    'font-display text-[26px] font-semibold tabular-nums',
                    quote.discountAmount > 0 ? 'text-teal-700' : 'text-ink',
                  )}
                >
                  {quote.isFree || quote.total === 0 ? 'Free' : money(quote.total, quote.currency)}
                </motion.span>
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={onClose} disabled={enrolling}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="accent"
              loading={enrolling}
              icon={<ArrowRight className="h-4 w-4" />}
              onClick={() => void confirm()}
            >
              {/* "Checkout" rather than "Enrol", because for a paid course this leads
                  to a payment page rather than straight into the lessons. */}
              {quote.isFree || quote.total === 0
                ? 'Enrol now'
                : `Checkout · ${money(quote.total, quote.currency)}`}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
