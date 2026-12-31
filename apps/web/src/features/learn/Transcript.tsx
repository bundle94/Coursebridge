import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { Skeleton } from '../../components/ui/Skeleton'
import { clock } from '../../lib/format'
import { parseVtt, type Cue } from '../../lib/vtt'
import { cn } from '../../lib/cn'

/**
 * The caption track as a readable, searchable column.
 *
 * The real value is not reading along - it is that a transcript makes a lesson
 * searchable. "Where did she talk about retries?" has no answer in a 20-minute video and
 * an instant one here, and every line is a seek.
 */
export function Transcript({
  captionsUrl,
  currentTime,
  onSeek,
}: {
  captionsUrl: string
  /** Playback position, so the line being spoken can be marked. */
  currentTime: number
  onSeek: (seconds: number) => void
}) {
  // Keyed on the track it was parsed from, so switching lesson reads as loading without
  // an effect having to blank it first - and a slow fetch cannot land on the wrong lesson.
  const [loaded, setLoaded] = useState<{ url: string; cues: Cue[] | null } | null>(null)
  const [query, setQuery] = useState('')
  const [follow, setFollow] = useState(true)
  const activeRef = useRef<HTMLLIElement>(null)

  useEffect(() => {
    let active = true

    void fetch(captionsUrl)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((text) => active && setLoaded({ url: captionsUrl, cues: parseVtt(text) }))
      .catch(() => active && setLoaded({ url: captionsUrl, cues: null }))

    return () => {
      active = false
    }
  }, [captionsUrl])

  const cues = loaded?.url === captionsUrl ? loaded.cues : null
  const failed = loaded?.url === captionsUrl && loaded.cues === null

  const activeIndex = useMemo(() => {
    if (!cues) return -1
    return cues.findIndex((c) => currentTime >= c.start && currentTime < c.end)
  }, [cues, currentTime])

  // Keep the spoken line in view, but stop the moment the reader scrolls or searches -
  // a panel that yanks itself back every few seconds is unusable for finding anything.
  useEffect(() => {
    if (!follow || query || activeIndex < 0) return
    activeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [activeIndex, follow, query])

  const shown = useMemo(() => {
    if (!cues) return []
    const term = query.trim().toLowerCase()
    if (!term) return cues.map((cue, i) => ({ cue, i }))
    return cues.map((cue, i) => ({ cue, i })).filter(({ cue }) => cue.text.toLowerCase().includes(term))
  }, [cues, query])

  if (failed) {
    return <p className="py-8 text-center text-[13.5px] text-ink-faint">The transcript could not be loaded.</p>
  }

  if (cues === null) {
    return (
      <div className="space-y-2 py-2">
        <Skeleton className="h-4 w-3/4 rounded" />
        <Skeleton className="h-4 w-2/3 rounded" />
        <Skeleton className="h-4 w-5/6 rounded" />
      </div>
    )
  }

  if (cues.length === 0) {
    return <p className="py-8 text-center text-[13.5px] text-ink-faint">This track has no captions in it.</p>
  }

  return (
    <div>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search this lesson"
          aria-label="Search the transcript"
          className="field pl-10 pr-10"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-faint hover:bg-sunken hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {query && (
        <p className="mb-2 text-[12.5px] text-ink-faint">
          {shown.length} {shown.length === 1 ? 'match' : 'matches'}
        </p>
      )}

      <ol
        // Scrolling by hand is a decision to look somewhere else; stop chasing playback
        // until the reader asks for it back.
        onWheel={() => setFollow(false)}
        onTouchMove={() => setFollow(false)}
        className="max-h-[360px] space-y-0.5 overflow-y-auto scrollbar-slim"
      >
        {shown.map(({ cue, i }) => (
          <li key={i} ref={i === activeIndex ? activeRef : undefined}>
            <button
              type="button"
              onClick={() => onSeek(cue.start)}
              className={cn(
                'flex w-full gap-3 rounded-lg py-1.5 pr-2 text-left transition',
                // A left marker rather than a deeper fill: teal-50 on the white panel is
                // 1.06:1, so the tint alone cannot say "this is the line playing now",
                // and darkening it enough to work would make the transcript look striped.
                // The bar is 5.5:1 against the panel and costs the text nothing.
                i === activeIndex
                  ? 'border-l-2 border-teal-600 bg-teal-50 pl-[calc(0.5rem-2px)]'
                  : 'border-l-2 border-transparent pl-[calc(0.5rem-2px)] hover:bg-sunken/60',
              )}
            >
              <span
                className={cn(
                  'shrink-0 pt-px text-[12px] tabular-nums',
                  i === activeIndex ? 'font-semibold text-teal-700' : 'text-ink-faint',
                )}
              >
                {clock(cue.start)}
              </span>
              <span
                className={cn(
                  'text-[13.5px] leading-relaxed',
                  i === activeIndex ? 'text-teal-900' : 'text-ink-muted',
                )}
              >
                {cue.text}
              </span>
            </button>
          </li>
        ))}
      </ol>

      {!follow && !query && (
        <button
          type="button"
          onClick={() => setFollow(true)}
          className="mt-2 text-[12.5px] font-medium text-teal-700 hover:underline"
        >
          Follow along again
        </button>
      )}
    </div>
  )
}
