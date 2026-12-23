import { useEffect, useRef, useState } from 'react'
import { Loader2, Search, X } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { Badge } from '../../components/ui/Badge'
import { chatApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { cn } from '../../lib/cn'
import type { DirectoryEntry } from '../../lib/types'

/**
 * Admin-only people picker. Typing a name queries the directory and drops down a list of
 * matches; choosing one opens (or reuses) a direct thread with them.
 */
export function PeopleSearch({
  onOpened,
  placeholder = 'Message anyone…',
  emptyHint = 'No other accounts yet.',
}: {
  onOpened: (threadId: string) => void
  placeholder?: string
  /** Shown when the directory comes back empty with no search term. */
  emptyHint?: string
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<DirectoryEntry[] | null>(null)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [opening, setOpening] = useState<string | null>(null)
  const [highlighted, setHighlighted] = useState(0)

  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Close when focus or a click goes elsewhere.
  useEffect(() => {
    const away = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [])

  useEffect(() => {
    if (!open) return
    setLoading(true)
    const timer = setTimeout(() => {
      void chatApi
        .directory(query.trim())
        .then((people) => {
          setResults(people)
          setHighlighted(0)
        })
        .catch(() => setResults([]))
        .finally(() => setLoading(false))
    }, 250)
    return () => clearTimeout(timer)
  }, [query, open])

  const start = async (person: DirectoryEntry) => {
    setOpening(person.id)
    try {
      const thread = await chatApi.openDirectThread(person.id)
      setQuery('')
      setOpen(false)
      setResults(null)
      onOpened(thread.id)
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setOpening(null)
    }
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!results?.length) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setHighlighted((i) => (i + 1) % results.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlighted((i) => (i - 1 + results.length) % results.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      void start(results[highlighted])
    } else if (event.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label="Search people to message"
          aria-expanded={open}
          aria-controls="people-results"
          role="combobox"
          aria-autocomplete="list"
          className="field h-9 pl-9 pr-8 text-[13.5px]"
        />
        {query && (
          <button
            onClick={() => {
              setQuery('')
              inputRef.current?.focus()
            }}
            aria-label="Clear"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-faint hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div
          id="people-results"
          role="listbox"
          className="absolute left-0 right-0 top-11 z-30 overflow-hidden rounded-xl border border-line
                     bg-surface shadow-lift"
        >
          {loading && results === null ? (
            <div className="flex items-center gap-2 px-3.5 py-3 text-[13px] text-ink-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Searching…
            </div>
          ) : !results?.length ? (
            <p className="px-3.5 py-3 text-[13px] text-ink-faint">
              {query ? `Nobody matching “${query}”.` : emptyHint}
            </p>
          ) : (
            <ul className="max-h-72 overflow-y-auto scrollbar-slim">
              {results.map((person, index) => (
                <li key={person.id}>
                  <button
                    role="option"
                    aria-selected={index === highlighted}
                    onMouseEnter={() => setHighlighted(index)}
                    onClick={() => void start(person)}
                    disabled={opening !== null}
                    className={cn(
                      'flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition',
                      index === highlighted ? 'bg-teal-50' : 'hover:bg-sunken/60',
                      opening === person.id && 'opacity-60',
                    )}
                  >
                    <Avatar name={person.fullName} src={person.avatarUrl} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-ink">
                        {person.fullName}
                      </span>
                      <span className="block truncate text-[12px] text-ink-faint">{person.email}</span>
                    </span>
                    {opening === person.id ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-teal-600" />
                    ) : (
                      <Badge tone="neutral">{person.role}</Badge>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
