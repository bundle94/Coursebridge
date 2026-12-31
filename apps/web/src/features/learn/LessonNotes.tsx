import { useEffect, useRef, useState } from 'react'
import { Pencil, Plus, Trash2, X } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/Skeleton'
import { coursesApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { clock } from '../../lib/format'
import { cn } from '../../lib/cn'
import type { LessonNote } from '../../lib/types'

/**
 * The student's own notes, each pinned to a moment in the lesson.
 *
 * Pinned is the whole point. "Explains the retry budget" is worth little on its own and
 * a lot when clicking it drops you at 7:42 - it turns a page of notes into an index of
 * the video, which is the thing a learner actually comes back for.
 *
 * Notes are private: the API filters every query by the caller, so not even the course's
 * creator can read them.
 */
export function LessonNotes({
  lessonId,
  currentTime,
  onSeek,
}: {
  lessonId: string
  /** Where playback is, so a new note knows what it is about. */
  currentTime: number
  onSeek: (seconds: number) => void
}) {
  // Keyed on the lesson for the same reason the transcript is: no blanking effect, and
  // a slow response cannot land on a lesson the reader has already left.
  const [loaded, setLoaded] = useState<{ lessonId: string; notes: LessonNote[] } | null>(null)
  const notes = loaded?.lessonId === lessonId ? loaded.notes : null
  const setNotes = (next: LessonNote[] | ((prev: LessonNote[]) => LessonNote[])) =>
    setLoaded((prev) => ({
      lessonId,
      notes: typeof next === 'function' ? next(prev?.lessonId === lessonId ? prev.notes : []) : next,
    }))
  const [draft, setDraft] = useState('')
  // The timestamp is captured when the box is opened, not when it is saved - otherwise a
  // note about something said at 7:42 is filed at 8:30, after you finished typing it.
  const [draftAt, setDraftAt] = useState<number | null>(null)
  const [editing, setEditing] = useState<LessonNote | null>(null)
  const [saving, setSaving] = useState(false)
  const boxRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    let active = true
    void coursesApi
      .notes(lessonId)
      .then((rows) => active && setLoaded({ lessonId, notes: rows }))
      .catch(() => active && setLoaded({ lessonId, notes: [] }))
    return () => {
      active = false
    }
  }, [lessonId])

  const startNote = () => {
    setEditing(null)
    setDraft('')
    setDraftAt(Math.floor(currentTime))
    // Focus after the box exists.
    window.setTimeout(() => boxRef.current?.focus(), 0)
  }

  const startEdit = (note: LessonNote) => {
    setEditing(note)
    setDraft(note.body)
    setDraftAt(note.seconds)
    window.setTimeout(() => boxRef.current?.focus(), 0)
  }

  const cancel = () => {
    setEditing(null)
    setDraft('')
    setDraftAt(null)
  }

  const save = async () => {
    const body = draft.trim()
    if (!body || draftAt === null) return

    setSaving(true)
    try {
      if (editing) {
        const updated = await coursesApi.updateNote(lessonId, editing.id, draftAt, body)
        setNotes((prev) =>
          prev.map((n) => (n.id === updated.id ? updated : n)).sort((a, b) => a.seconds - b.seconds),
        )
      } else {
        const created = await coursesApi.addNote(lessonId, draftAt, body)
        setNotes((prev) => [...prev, created].sort((a, b) => a.seconds - b.seconds))
      }
      cancel()
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  const remove = async (note: LessonNote) => {
    // Optimistic: a note is one line of text, and putting it back on failure is kinder
    // than a confirmation dialog on every delete.
    const before = notes ?? []
    setNotes(before.filter((n) => n.id !== note.id))
    try {
      await coursesApi.removeNote(lessonId, note.id)
    } catch (err) {
      setNotes(before)
      toast.error(toApiError(err).message)
    }
  }

  return (
    <div>
      {draftAt === null ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          icon={<Plus className="h-4 w-4" />}
          onClick={startNote}
        >
          Add a note at {clock(Math.floor(currentTime))}
        </Button>
      ) : (
        <div className="rounded-xl border border-line bg-canvas p-3">
          <div className="mb-2 flex items-center gap-2">
            {/* Same token as the saved notes below, so the draft reads as one of them. */}
            <span className="rounded-md bg-teal-600 px-2 py-0.5 text-[12px] font-semibold tabular-nums text-white">
              {clock(draftAt)}
            </span>
            <span className="text-[12.5px] text-ink-faint">
              {editing ? 'Editing a note' : 'New note at this point'}
            </span>
            <button
              type="button"
              onClick={cancel}
              aria-label="Cancel"
              className="ml-auto rounded-md p-1 text-ink-faint hover:bg-sunken hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <textarea
            ref={boxRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              // Enter saves; the shortcut handler on the document ignores this field, so
              // the space bar types a space rather than pausing the video.
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void save()
              } else if (e.key === 'Escape') {
                cancel()
              }
            }}
            rows={3}
            maxLength={2000}
            placeholder="What is worth remembering here?"
            className="field resize-y"
          />

          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={cancel}>Cancel</Button>
            <Button type="button" size="sm" loading={saving} disabled={!draft.trim()} onClick={() => void save()}>
              {editing ? 'Save note' : 'Add note'}
            </Button>
          </div>
        </div>
      )}

      {notes === null ? (
        <div className="mt-4 space-y-2">
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
      ) : notes.length === 0 ? (
        <p className="mt-4 text-[13.5px] text-ink-faint">
          No notes on this lesson yet. Anything you add is private to you.
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {notes.map((note) => (
            <li
              key={note.id}
              className={cn(
                'group/note flex items-start gap-3 rounded-xl border border-line bg-canvas px-3 py-2.5',
                editing?.id === note.id && 'border-teal-400 bg-teal-50',
              )}
            >
              <button
                type="button"
                onClick={() => onSeek(note.seconds)}
                title={`Jump to ${clock(note.seconds)}`}
                /*
                  Solid rather than a pale tint. teal-50 on the row's canvas measures
                  1.01:1 - the same lightness, separated only by a cool undertone against
                  a warm grey, which reads as a smudge rather than a control. This is the
                  one timestamp you can click, so it is worth looking like it: teal-600
                  gives 5.1:1 against the row and 5.5:1 for the label.
                */
                className="shrink-0 rounded-md bg-teal-600 px-2 py-0.5 text-[12px] font-semibold tabular-nums
                           text-white transition hover:bg-teal-700"
              >
                {clock(note.seconds)}
              </button>

              <p className="min-w-0 flex-1 whitespace-pre-line text-[13.5px] leading-relaxed text-ink">
                {note.body}
              </p>

              <span className="flex shrink-0 gap-0.5 opacity-0 transition group-hover/note:opacity-100 focus-within:opacity-100">
                <button
                  type="button"
                  onClick={() => startEdit(note)}
                  aria-label="Edit note"
                  className="rounded-md p-1.5 text-ink-faint transition hover:bg-sunken hover:text-ink"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void remove(note)}
                  aria-label="Delete note"
                  className="rounded-md p-1.5 text-ink-faint transition hover:bg-amber-50 hover:text-amber-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
