import { FileText, Video } from 'lucide-react'
import { Modal } from './ui/Modal'
import { Badge } from './ui/Badge'
import { LessonPlayer } from './LessonPlayer'
import { resolveMedia } from '../lib/media'
import { clock } from '../lib/format'
import type { Lesson } from '../lib/types'

/**
 * Plays one lesson in place.
 *
 * Used for the two cases where someone should watch a lesson without being enrolled in the
 * course: a free preview on the course page, and an administrator checking the content
 * during review. Both already receive the video URL from the API - a preview lesson carries
 * it for anyone, and a reviewer gets every lesson - so this is only about not sending them
 * somewhere else to watch it.
 *
 * Nothing here reports progress. Neither viewer is enrolled, so there is no progress to
 * record, and the player treats those callbacks as optional.
 */
export function LessonVideoModal({
  lesson,
  onClose,
}: {
  lesson: Lesson | null
  onClose: () => void
}) {
  if (!lesson) return null

  const pdfs = lesson.resources.filter((r) => r.kind === 'Pdf')

  return (
    <Modal open onClose={onClose} size="xl" title={lesson.title}>
      <div className="space-y-4">
        {lesson.videoUrl ? (
          <LessonPlayer key={lesson.id} src={resolveMedia(lesson.videoUrl)} />
        ) : (
          <div className="flex aspect-video items-center justify-center rounded-2xl border border-dashed border-line bg-surface">
            <div className="text-center">
              <Video className="mx-auto h-7 w-7 text-ink-faint" />
              <p className="mt-2 text-sm text-ink-muted">This lesson has no video.</p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 text-[12.5px] text-ink-faint">
          <span className="tabular-nums">{clock(lesson.durationSeconds)}</span>
          {lesson.isPreview && <Badge tone="amber">Free preview</Badge>}
        </div>

        {lesson.description && (
          <p className="whitespace-pre-line text-[14px] leading-relaxed text-ink-muted">
            {lesson.description}
          </p>
        )}

        {pdfs.length > 0 && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            {pdfs.map((pdf) => (
              <a
                key={pdf.id}
                href={resolveMedia(pdf.url)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-[13px] font-medium text-ink-muted transition hover:border-teal-300 hover:text-teal-700"
              >
                <FileText className="h-3.5 w-3.5" />
                {pdf.title}
              </a>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}
