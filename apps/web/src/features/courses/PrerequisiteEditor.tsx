import { useEffect, useRef, useState } from 'react'
import { Link2, Search, X } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { coursesApi } from '../../api/endpoints'
import { cn } from '../../lib/cn'
import type { CourseOption, Prerequisite } from '../../lib/types'

/** Long enough that a single letter does not fire a request for half the catalogue. */
const MIN_QUERY = 2
const DEBOUNCE_MS = 250

/**
 * Prerequisites, each either free text or a pointer at another course.
 *
 * The two are deliberately the same control rather than a text field and a separate
 * course picker: most prerequisites are not courses ("comfortable with Figma"), and a
 * creator should not have to decide which kind they are before they start typing. They
 * type, and if the platform happens to teach the thing they are describing, it offers
 * the link. Ignoring the dropdown leaves plain text, which behaves exactly as before.
 */
export function PrerequisiteEditor({
  value,
  onChange,
  excludeCourseId,
}: {
  value: Prerequisite[]
  onChange: (next: Prerequisite[]) => void
  /** The course being edited, so it cannot be offered as its own prerequisite. */
  excludeCourseId?: string
}) {
  const [draft, setDraft] = useState('')
  const [results, setResults] = useState<CourseOption[]>([])
  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState(-1)
  const boxRef = useRef<HTMLDivElement>(null)

  // Debounced, and guarded by `current` so a slow early response cannot overwrite the
  // results for what is now in the box.
  useEffect(() => {
    const term = draft.trim()
    if (term.length < MIN_QUERY) {
      setResults([])
      return
    }

    let current = true
    const timer = window.setTimeout(() => {
      void coursesApi
        .search(term, excludeCourseId)
        .then((rows) => {
          if (!current) return
          setResults(rows)
          setHighlighted(-1)
        })
        .catch(() => current && setResults([]))
    }, DEBOUNCE_MS)

    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [draft, excludeCourseId])

  // A click anywhere else is a decision not to pick from the list.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const add = (item: Prerequisite) => {
    // Adding the same course twice says nothing the first one did not.
    const duplicate = value.some((p) =>
      item.courseId ? p.courseId === item.courseId : !p.courseId && p.text === item.text,
    )
    if (!duplicate) onChange([...value, item])

    setDraft('')
    setResults([])
    setOpen(false)
    setHighlighted(-1)
  }

  const addTyped = () => {
    const text = draft.trim()
    if (text) add({ text })
  }

  const visible = open && results.length > 0

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' && visible) {
      e.preventDefault()
      setHighlighted((i) => (i + 1) % results.length)
    } else if (e.key === 'ArrowUp' && visible) {
      e.preventDefault()
      setHighlighted((i) => (i <= 0 ? results.length - 1 : i - 1))
    } else if (e.key === 'Escape') {
      setOpen(false)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      // Enter takes the highlighted course if the creator moved to one, and otherwise
      // the text as typed - so the dropdown never hijacks a plain entry.
      const picked = visible && highlighted >= 0 ? results[highlighted] : null
      if (picked) add({ text: picked.title, courseId: picked.id, slug: picked.slug })
      else addTyped()
    }
  }

  return (
    <div>
      {value.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-2">
          {value.map((item, index) => (
            <li
              key={`${item.courseId ?? item.text}-${index}`}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px]',
                item.courseId
                  ? 'border-teal-200 bg-teal-50 text-teal-900'
                  : 'border-line bg-canvas text-ink',
              )}
            >
              {item.courseId && <Link2 className="h-3.5 w-3.5 shrink-0 text-teal-700" aria-hidden />}
              {item.text}
              <button
                type="button"
                onClick={() => onChange(value.filter((_, i) => i !== index))}
                aria-label={`Remove ${item.text}`}
                className="rounded-full p-0.5 text-ink-faint transition hover:bg-surface hover:text-ink"
              >
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <div ref={boxRef} className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <input
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value)
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            placeholder="Comfortable with Figma, or search for a course"
            aria-label="Add a prerequisite"
            aria-expanded={visible}
            aria-autocomplete="list"
            role="combobox"
            className="field pl-10"
          />

          {visible && (
            <ul
              role="listbox"
              aria-label="Matching courses"
              className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-line
                         bg-surface py-1 shadow-lift scrollbar-slim"
            >
              {results.map((course, i) => (
                <li key={course.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={i === highlighted}
                    // Mouse *move*, not enter: scrolling the list under a stationary
                    // pointer would otherwise steal the highlight from the keyboard.
                    onMouseMove={() => setHighlighted(i)}
                    onClick={() => add({ text: course.title, courseId: course.id, slug: course.slug })}
                    className={cn(
                      'flex w-full items-center gap-2 px-3.5 py-2 text-left',
                      i === highlighted ? 'bg-teal-50' : 'hover:bg-sunken/60',
                    )}
                  >
                    <Link2 className="h-3.5 w-3.5 shrink-0 text-teal-700" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">{course.title}</span>
                    <span className="shrink-0 text-[12px] text-ink-faint">{course.category}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <Button type="button" variant="secondary" onClick={addTyped}>
          Add
        </Button>
      </div>
    </div>
  )
}
