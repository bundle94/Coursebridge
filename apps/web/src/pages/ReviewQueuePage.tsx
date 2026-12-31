import { PageHeader } from '../components/AppShell'
import { ModerationPanel } from '../features/admin/ModerationPanel'

/**
 * Courses waiting to be let onto the platform.
 *
 * Its own page rather than a tab in the admin console: it is a worklist somebody sits in
 * for a stretch, it is reached straight from the navigation with a count beside it, and a
 * queue that lives behind a tab cannot be linked to or bookmarked as a destination.
 */
export function ReviewQueuePage() {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Moderation"
        title="Review queue"
        description="Courses submitted by creators, waiting for a decision before students see them."
      />
      <ModerationPanel />
    </div>
  )
}
