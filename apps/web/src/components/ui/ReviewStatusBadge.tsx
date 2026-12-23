import { CheckCircle2, Clock, FileEdit, MessageSquareWarning, XCircle } from 'lucide-react'
import { Badge } from './Badge'
import type { CourseReviewStatus } from '../../lib/types'

const LOOK: Record<
  CourseReviewStatus,
  { tone: 'neutral' | 'teal' | 'amber' | 'success' | 'muted'; label: string; icon: React.ReactNode }
> = {
  Draft: { tone: 'neutral', label: 'Draft', icon: <FileEdit className="h-3 w-3" /> },
  PendingReview: { tone: 'teal', label: 'In review', icon: <Clock className="h-3 w-3" /> },
  Approved: { tone: 'success', label: 'Published', icon: <CheckCircle2 className="h-3 w-3" /> },
  ChangesRequested: {
    tone: 'amber',
    label: 'Changes requested',
    icon: <MessageSquareWarning className="h-3 w-3" />,
  },
  Rejected: { tone: 'amber', label: 'Rejected', icon: <XCircle className="h-3 w-3" /> },
}

/**
 * Where a course sits in review. "Approved" reads as "Published" to a creator, because
 * that is what approval means to them.
 */
export function ReviewStatusBadge({
  status,
  isPublished,
  className,
}: {
  status: CourseReviewStatus
  /** An approved course that was later taken down should not claim to be published. */
  isPublished?: boolean
  className?: string
}) {
  const look =
    status === 'Approved' && isPublished === false
      ? { tone: 'neutral' as const, label: 'Unpublished', icon: <FileEdit className="h-3 w-3" /> }
      : LOOK[status]

  return (
    <Badge tone={look.tone} className={className}>
      {look.icon}
      {look.label}
    </Badge>
  )
}
