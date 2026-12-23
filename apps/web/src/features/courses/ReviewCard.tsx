import { useState } from 'react'
import { CornerDownRight, Pencil, Reply, Trash2 } from 'lucide-react'
import { ReportButton } from '../reports/ReportButton'
import { ConfirmDialog, useConfirm } from '../../components/ui/ConfirmDialog'
import { Avatar } from '../../components/ui/Avatar'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Textarea } from '../../components/ui/Field'
import { StarRating } from '../../components/ui/StarRating'
import { reviewsApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { relativeTime } from '../../lib/format'
import type { CourseReview } from '../../lib/types'

export function ReviewCard({
  review,
  courseId,
  canReply,
  onEditOwn,
  onChanged,
}: {
  review: CourseReview
  courseId: string
  /** True when the viewer is the course's creator (or an admin). */
  canReply: boolean
  onEditOwn?: () => void
  onChanged: () => void | Promise<void>
}) {
  const [replying, setReplying] = useState(false)
  const { ask, dialogProps } = useConfirm()
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)

  const openReply = () => {
    setDraft(review.reply?.body ?? '')
    setReplying(true)
  }

  const submitReply = async (event: React.FormEvent) => {
    event.preventDefault()
    const body = draft.trim()
    if (!body) return

    setSaving(true)
    try {
      await reviewsApi.reply(courseId, review.id, body)
      toast.success(review.reply ? 'Reply updated.' : 'Reply posted.')
      setReplying(false)
      await onChanged()
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  const removeReply = () =>
    ask({
      title: 'Remove your reply?',
      message: 'Your public response to this review will be deleted. This cannot be undone.',
      confirmLabel: 'Remove',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await reviewsApi.removeReply(courseId, review.id)
          toast.success('Reply removed.')
          setReplying(false)
          await onChanged()
        } catch (err) {
          toast.error(toApiError(err).message)
        }
      },
    })

  // Your own review looks exactly like everyone else's. The "Your review" badge already
  // says whose it is, so tinting or outlining the card only made it look like a different
  // kind of thing.
  return (
    <li className="card p-5">
      <div className="flex items-start gap-3">
        <Avatar name={review.studentName} src={review.studentAvatarUrl} size="sm" />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[14px] font-semibold text-ink">{review.studentName}</p>
            {review.isMine && <Badge tone="teal">Your review</Badge>}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-2">
            <StarRating value={review.rating} size="xs" />
            <span className="text-[12.5px] text-ink-faint">
              {relativeTime(review.createdAt)}
              {review.updatedAt && ' · edited'}
            </span>
          </div>

          {review.body && (
            <p className="mt-2.5 whitespace-pre-wrap text-[14.5px] leading-relaxed text-ink-muted">
              {review.body}
            </p>
          )}
        </div>

        {!review.isMine && (
          <ReportButton
            target="Review"
            targetId={review.id}
            label={`${review.studentName}'s review`}
            className="ml-auto"
          />
        )}

        {review.isMine && onEditOwn && (
          <button
            onClick={onEditOwn}
            aria-label="Edit your review"
            className="shrink-0 rounded-lg p-1.5 text-ink-faint transition hover:bg-sunken hover:text-ink"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Creator response */}
      {review.reply && !replying && (
        <div className="mt-4 ml-2 rounded-xl border-l-2 border-teal-500 bg-teal-50/60 py-3 pl-4 pr-3.5">
          <div className="flex items-start gap-2.5">
            <CornerDownRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" aria-hidden />
            <Avatar name={review.reply.authorName} src={review.reply.authorAvatarUrl} size="xs" />

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[13px] font-semibold text-ink">{review.reply.authorName}</p>
                <Badge tone="teal">Creator</Badge>
                <span className="text-[12px] text-ink-faint">
                  {relativeTime(review.reply.repliedAt)}
                  {review.reply.updatedAt && ' · edited'}
                </span>
              </div>
              <p className="mt-1.5 whitespace-pre-wrap text-[14px] leading-relaxed text-ink-muted">
                {review.reply.body}
              </p>
            </div>

            {canReply && (
              <div className="flex shrink-0 gap-0.5">
                <button
                  onClick={openReply}
                  aria-label="Edit your reply"
                  className="rounded-lg p-1.5 text-ink-faint transition hover:bg-teal-100 hover:text-ink"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={removeReply}
                  aria-label="Remove your reply"
                  className="rounded-lg p-1.5 text-ink-faint transition hover:bg-amber-100 hover:text-amber-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reply composer */}
      {replying && (
        <form onSubmit={submitReply} className="mt-4 ml-2 border-l-2 border-teal-500 pl-4">
          <Textarea
            label={review.reply ? 'Edit your reply' : `Reply to ${review.studentName.split(' ')[0]}`}
            rows={3}
            maxLength={2000}
            autoFocus
            placeholder="Thanks for the feedback…"
            hint="Your reply is public and appears under this review."
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            disabled={saving}
          />
          <div className="mt-3 flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setReplying(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={saving} disabled={!draft.trim()}>
              {review.reply ? 'Save reply' : 'Post reply'}
            </Button>
          </div>
        </form>
      )}

      {/* Reply affordance when there is no response yet */}
      {canReply && !review.reply && !replying && (
        <button
          onClick={openReply}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[13px]
                     font-medium text-teal-700 transition hover:bg-teal-50"
        >
          <Reply className="h-3.5 w-3.5" />
          Reply to this review
        </button>
      )}
      <ConfirmDialog {...dialogProps} />
    </li>
  )
}
