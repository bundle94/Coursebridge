import { useCallback, useEffect, useState } from 'react'
import { Filter, Star, Trash2, X } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { InfoTooltip } from '../../components/ui/InfoTooltip'
import { Skeleton } from '../../components/ui/Skeleton'
import { Textarea } from '../../components/ui/Field'
import { RatingBreakdown, StarInput, StarRating } from '../../components/ui/StarRating'
import { ReviewCard } from './ReviewCard'
import { ConfirmDialog, useConfirm } from '../../components/ui/ConfirmDialog'
import { reviewsApi, type ReviewSort } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { useAuth } from '../../store/auth'
import { cn } from '../../lib/cn'
import type { CourseReview, RatingSummary } from '../../lib/types'

const PAGE_SIZE = 5

export function CourseReviews({
  courseId,
  initialSummary,
  isEnrolled,
  isOwner,
  onSummaryChange,
}: {
  courseId: string
  initialSummary: RatingSummary
  isEnrolled: boolean
  /** The signed-in user is this course's creator. */
  isOwner: boolean
  /** Lets the page header keep its headline average in step with edits here. */
  onSummaryChange?: (summary: RatingSummary) => void
}) {
  const { user, can } = useAuth()

  const [summary, setSummary] = useState<RatingSummary>(initialSummary)
  const [reviews, setReviews] = useState<CourseReview[] | null>(null)
  const [myReview, setMyReview] = useState<CourseReview | null>(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<ReviewSort>('recent')
  const [starFilter, setStarFilter] = useState<number | null>(null)

  const [composing, setComposing] = useState(false)
  const { ask, dialogProps } = useConfirm()
  const [draftRating, setDraftRating] = useState(0)
  const [draftBody, setDraftBody] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setReviews(null)
    try {
      const result = await reviewsApi.list(courseId, {
        sort,
        stars: starFilter ?? undefined,
        page,
        pageSize: PAGE_SIZE,
      })
      setReviews(result.items)
      setTotal(result.total)
      setSummary(result.summary)
      setMyReview(result.myReview ?? null)
      onSummaryChange?.(result.summary)
    } catch {
      setReviews([])
    }
    // onSummaryChange is a render-stable callback from the parent in practice; including
    // it here would refetch on every parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, sort, starFilter, page])

  useEffect(() => {
    void load()
  }, [load])

  const canReview = can('ReviewEnrolledCourse') && isEnrolled && !isOwner
  const canReply = isOwner && can('RespondToReviews')

  const openComposer = () => {
    setDraftRating(myReview?.rating ?? 0)
    setDraftBody(myReview?.body ?? '')
    setComposing(true)
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (draftRating < 1) return

    setSaving(true)
    try {
      await reviewsApi.upsert(courseId, draftRating, draftBody.trim() || undefined)
      toast.success(myReview ? 'Your review has been updated.' : 'Thanks for the review.')
      setComposing(false)
      setStarFilter(null)
      setPage(1)
      await load()
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  const removeMine = () =>
    ask({
      title: 'Remove your review?',
      message: 'Your rating and what you wrote will be deleted. This cannot be undone.',
      confirmLabel: 'Remove',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await reviewsApi.remove(courseId)
          toast.success('Your review has been removed.')
          setMyReview(null)
          setComposing(false)
          await load()
        } catch (err) {
          toast.error(toApiError(err).message)
        }
      },
    })

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const average = summary.average ?? 0

  return (
    <section id="reviews" className="scroll-mt-24">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-[19px] font-semibold tracking-tight text-ink">
          Ratings and reviews
        </h2>

        {/*
          The "?" sits in this slot whether or not the button does. Who may review is
          exactly the question somebody asks when the button is missing, so hiding the
          explanation along with the button would answer it for nobody.
        */}
        {!composing && !isOwner && (
          <div className="flex items-center gap-2">
            <InfoTooltip title="Who can review">
              {canReview
                ? 'Reviews come from students enrolled in the course, so they reflect having actually taken it.'
                : user
                  ? 'Only students enrolled in this course can review it.'
                  : 'Sign in and enrol to leave a review.'}
            </InfoTooltip>

            {canReview && (
              <Button
                size="sm"
                variant={myReview ? 'secondary' : 'primary'}
                onClick={openComposer}
              >
                {myReview ? 'Edit your review' : 'Write a review'}
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Summary */}
      <div className="card mb-5 grid gap-7 p-6 sm:grid-cols-[auto_1fr]">
        <div className="flex flex-col items-center justify-center sm:w-40">
          <p className="font-display text-[48px] font-semibold leading-none tracking-tight text-ink">
            {summary.count > 0 ? average.toFixed(1) : '—'}
          </p>
          <StarRating value={average} size="md" className="mt-2.5" />
          <p className="mt-2 text-[13px] text-ink-muted">
            {summary.count === 0
              ? 'No ratings yet'
              : `${summary.count} ${summary.count === 1 ? 'review' : 'reviews'}`}
          </p>
        </div>

        <div className="min-w-0">
          <RatingBreakdown
            distribution={summary.distribution}
            total={summary.count}
            active={starFilter}
            onSelect={(stars) => {
              setStarFilter(stars)
              setPage(1)
            }}
          />
          {summary.count > 0 && !starFilter && (
            <p className="mt-2.5 text-[12.5px] text-ink-faint">
              Select a bar to filter the list below. Nothing is deleted.
            </p>
          )}
        </div>
      </div>

      {/* Composer */}
      {composing && (
        <form onSubmit={submit} className="card mb-5 p-6">
          <h3 className="font-display text-[15px] font-semibold text-ink">
            {myReview ? 'Update your review' : `How was this course?`}
          </h3>
          <p className="mt-1 text-[13.5px] text-ink-muted">
            Your name and photo appear with it. Other learners use this to decide.
          </p>

          <div className="mt-5">
            <StarInput value={draftRating} onChange={setDraftRating} disabled={saving} />
          </div>

          <div className="mt-5">
            <Textarea
              label="Your review"
              rows={5}
              maxLength={2000}
              placeholder="What worked, what did not, and who you would recommend it to."
              hint={`Optional. ${2000 - draftBody.length} characters left.`}
              value={draftBody}
              onChange={(e) => setDraftBody(e.target.value)}
              disabled={saving}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            {myReview && (
              <Button
                type="button"
                variant="danger"
                icon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={removeMine}
                disabled={saving}
              >
                Remove
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={() => setComposing(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={draftRating < 1}>
              {myReview ? 'Save changes' : 'Post review'}
            </Button>
          </div>
        </form>
      )}

      {/* Active filter - stated plainly, because hiding rows looks like losing them */}
      {starFilter !== null && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <Filter className="h-4 w-4 shrink-0 text-amber-700" aria-hidden />
          <p className="min-w-0 flex-1 text-[13.5px] text-amber-900">
            <span className="font-semibold">Filtered to {starFilter}-star reviews.</span>{' '}
            Showing {total} of {summary.count}. The others are hidden, not deleted.
          </p>
          <Button
            size="sm"
            variant="secondary"
            icon={<X className="h-3.5 w-3.5" />}
            onClick={() => {
              setStarFilter(null)
              setPage(1)
            }}
          >
            Show all reviews
          </Button>
        </div>
      )}

      {/* Sort */}
      {summary.count > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-[12.5px] text-ink-faint">Sort</span>
          {([
            { key: 'recent' as const, label: 'Most recent' },
            { key: 'highest' as const, label: 'Highest first' },
            { key: 'lowest' as const, label: 'Lowest first' },
          ]).map((option) => (
            <button
              key={option.key}
              onClick={() => {
                setSort(option.key)
                setPage(1)
              }}
              className={cn(
                'rounded-full border px-3 py-1 text-[12.5px] font-medium transition',
                sort === option.key
                  ? 'border-teal-600 bg-teal-600 text-white'
                  : 'border-line bg-surface text-ink-muted hover:border-teal-300 hover:text-teal-700',
              )}
            >
              {option.label}
            </button>
          ))}

          <span className="ml-auto text-[12.5px] text-ink-faint">
            {starFilter === null
              ? `${summary.count} ${summary.count === 1 ? 'review' : 'reviews'}`
              : `${total} of ${summary.count} shown`}
          </span>
        </div>
      )}

      {/* List */}
      {reviews === null ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full rounded-2xl" />
        </div>
      ) : reviews.length === 0 && !starFilter ? (
        // A course with no reviews says so already - the summary above reads "—" with an
        // empty breakdown. A panel repeating it is just a second way of saying nothing.
        null
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface/60 px-6 py-10 text-center">
          <Star className="mx-auto h-5 w-5 text-ink-faint" />
          <p className="mt-3 text-[14px] font-medium text-ink">
            No {starFilter}-star reviews
          </p>
          <p className="mt-1 text-[13.5px] text-ink-muted">
            This course has {summary.count} {summary.count === 1 ? 'review' : 'reviews'},
            none of them {starFilter} stars.
          </p>
          <Button
            size="sm"
            variant="secondary"
            className="mt-4"
            onClick={() => {
              setStarFilter(null)
              setPage(1)
            }}
          >
            Show all reviews
          </Button>
        </div>
      ) : (
        <ul className="space-y-3">
          {reviews.map((review) => (
            <ReviewCard
              key={review.id}
              review={review}
              courseId={courseId}
              canReply={canReply}
              onEditOwn={review.isMine ? openComposer : undefined}
              onChanged={load}
            />
          ))}
        </ul>
      )}

      {pageCount > 1 && (
        <div className="mt-5 flex items-center justify-center gap-2">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span className="px-2 text-[13px] text-ink-muted">
            Page {page} of {pageCount}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= pageCount}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      )}

      <ConfirmDialog {...dialogProps} />
    </section>
  )
}
