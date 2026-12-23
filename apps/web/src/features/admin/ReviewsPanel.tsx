import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CornerDownRight, MessageSquareOff, Search, Trash2 } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { StarRating } from '../../components/ui/StarRating'
import { Skeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'
import { ConfirmDialog, useConfirm } from '../../components/ui/ConfirmDialog'
import { adminApi, reviewsApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { relativeTime } from '../../lib/format'
import { cn } from '../../lib/cn'
import type { AdminReview } from '../../lib/types'

const PAGE_SIZE = 20

/**
 * Finding and removing a review.
 *
 * The removal itself is not new - the API has always admitted an admin for anyone's review -
 * but nothing ever called it with a studentId, so the capability existed and could not be
 * reached. Without a list there was no way to find a review in the first place.
 */
export function ReviewsPanel() {
  const [reviews, setReviews] = useState<AdminReview[] | null>(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [rating, setRating] = useState<number | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const { ask, dialogProps } = useConfirm()

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search), 300)
    return () => clearTimeout(timer)
  }, [search])

  const load = () => {
    setReviews(null)
    void adminApi
      .reviews({ q: query || undefined, rating: rating ?? undefined, page, pageSize: PAGE_SIZE })
      .then((result) => {
        setReviews(result.items)
        setTotal(result.total)
      })
      .catch(() => setReviews([]))
  }

  useEffect(load, [query, rating, page])

  const remove = (review: AdminReview) =>
    ask({
      title: 'Remove this review?',
      message: `${review.studentName}'s review of “${review.courseTitle}” will be deleted. This cannot be undone.`,
      confirmLabel: 'Remove',
      tone: 'danger',
      onConfirm: async () => {
        setBusyId(review.id)
        try {
          // The studentId is what makes this an admin removal rather than "delete mine".
          await reviewsApi.remove(review.courseId, review.studentId)
          toast.success('Review removed.')
          load()
        } catch (err) {
          toast.error(toApiError(err).message)
        } finally {
          setBusyId(null)
        }
      },
    })

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Search the text, a course or a person"
            aria-label="Search reviews"
            className="field pl-10"
          />
        </div>

        <div
          role="group"
          aria-label="Filter by rating"
          className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1"
        >
          <button
            onClick={() => {
              setRating(null)
              setPage(1)
            }}
            aria-pressed={rating === null}
            className={cn(
              'rounded-lg px-3 py-1.5 text-[13px] font-medium transition',
              rating === null ? 'bg-teal-600 text-white shadow-sm' : 'text-ink-muted hover:bg-sunken',
            )}
          >
            All
          </button>
          {[5, 4, 3, 2, 1].map((stars) => (
            <button
              key={stars}
              onClick={() => {
                setRating(stars)
                setPage(1)
              }}
              aria-pressed={rating === stars}
              aria-label={`${stars} star reviews`}
              className={cn(
                'rounded-lg px-2.5 py-1.5 text-[13px] font-medium tabular-nums transition',
                rating === stars ? 'bg-teal-600 text-white shadow-sm' : 'text-ink-muted hover:bg-sunken',
              )}
            >
              {stars}★
            </button>
          ))}
        </div>
      </div>

      {reviews !== null && (
        <p className="mb-3 text-[13px] text-ink-faint">
          {total} {total === 1 ? 'review' : 'reviews'}
        </p>
      )}

      {reviews === null ? (
        <div className="card space-y-3 p-5">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : reviews.length === 0 ? (
        <EmptyState
          icon={<MessageSquareOff className="h-5 w-5" />}
          title="Nothing matched"
          description="No review fits those filters."
        />
      ) : (
        <div className="card overflow-hidden">
          <ul>
            {reviews.map((review) => (
              <li key={review.id} className="border-b border-line px-5 py-4 last:border-0">
                <div className="flex flex-wrap items-start gap-3">
                  <Avatar name={review.studentName} src={review.studentAvatarUrl} size="sm" />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13.5px] font-medium text-ink">{review.studentName}</span>
                      <StarRating value={review.rating} size="sm" />
                      <span className="text-[12.5px] text-ink-faint">
                        {relativeTime(review.createdAt)}
                      </span>
                    </div>

                    <Link
                      to={`/app/courses/${review.courseId}`}
                      className="text-[12.5px] text-ink-muted underline-offset-2 hover:text-teal-700 hover:underline"
                    >
                      {review.courseTitle}
                    </Link>

                    {review.body && (
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink">{review.body}</p>
                    )}

                    {review.reply && (
                      <p className="mt-2 flex items-start gap-1.5 border-l-2 border-line pl-2.5 text-[13px] leading-relaxed text-ink-muted">
                        <CornerDownRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint" />
                        {review.reply}
                      </p>
                    )}
                  </div>

                  <Button
                    variant="danger"
                    size="sm"
                    loading={busyId === review.id}
                    onClick={() => remove(review)}
                    icon={<Trash2 className="h-3.5 w-3.5" />}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Pagination
        className="mt-5"
        page={page}
        pageCount={Math.max(1, Math.ceil(total / PAGE_SIZE))}
        total={total}
        pageSize={PAGE_SIZE}
        itemLabel="reviews"
        onChange={setPage}
      />

      <ConfirmDialog {...dialogProps} />
    </>
  )
}
