import { PageHeader } from '../components/AppShell'
import { ReportsPanel } from '../features/admin/ReportsPanel'

/**
 * Things people have flagged after publication - the counterpart to the review queue,
 * which only ever sees a course before it goes live.
 */
export function ReportsPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Moderation"
        title="Reports"
        description="Courses, reviews and people flagged by members of the platform."
      />
      <ReportsPanel />
    </div>
  )
}
