import { useEffect, useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { coursesApi } from '../../api/endpoints'
import { resolveMedia } from '../../lib/media'
import { clock } from '../../lib/format'
import type { AdvertPlayback } from '../../lib/types'

/**
 * Plays a booked video advert in the lesson player's place.
 *
 * A bare <video> rather than LessonPlayer: that one has a scrub bar, and letting someone
 * drag to the end of an advert defeats the point of having one. There are no controls
 * beyond mute - the only ways out are the skip button, once it is earned, and leaving
 * the page, which is deliberately still possible.
 */
export function VideoAd({
  advert,
  label,
  onDone,
  doneLabel,
}: {
  advert: AdvertPlayback
  label: string
  onDone: () => void
  doneLabel: string
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [remaining, setRemaining] = useState(advert.skipAfterSeconds)
  const [left, setLeft] = useState(advert.durationSeconds)
  const [muted, setMuted] = useState(true)

  useEffect(() => {
    if (remaining <= 0) return
    const timer = window.setTimeout(() => setRemaining((n) => n - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [remaining])

  const openAdvertiser = () => {
    if (!advert.clickThroughUrl) return
    void coursesApi.recordAdvertClick(advert.id).catch(() => {})
    window.open(advert.clickThroughUrl, '_blank', 'noopener,noreferrer')
  }

  return (
    <section
      aria-label="Advertisement"
      className="relative aspect-video w-full overflow-hidden rounded-2xl bg-stage-900"
    >
      <video
        ref={videoRef}
        src={resolveMedia(advert.videoUrl)}
        autoPlay
        muted={muted}
        playsInline
        className="h-full w-full object-contain"
        onTimeUpdate={(e) =>
          setLeft(Math.max(0, Math.ceil(e.currentTarget.duration - e.currentTarget.currentTime)))
        }
        // Reaching the end is the same as skipping: the slot is finished either way.
        onEnded={onDone}
      />

      <div className="pointer-events-none absolute left-4 top-4 flex items-center gap-2">
        <span className="rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
          Ad
        </span>
        <span className="rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white/90">
          {advert.advertiser}
        </span>
        <span className="rounded-full bg-black/55 px-2.5 py-1 text-[11px] text-white/70">
          {label}
        </span>
      </div>

      <div className="absolute inset-x-4 bottom-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setMuted((m) => !m)}
            className="rounded-lg bg-black/55 px-3 py-1.5 text-[12.5px] font-medium text-white transition hover:bg-black/70"
          >
            {muted ? 'Unmute' : 'Mute'}
          </button>

          {advert.clickThroughUrl && (
            <button
              onClick={openAdvertiser}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/90 px-3 py-1.5 text-[12.5px] font-semibold text-stage-900 transition hover:bg-white"
            >
              Learn more
              <ExternalLink className="h-3 w-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {Number.isFinite(left) && left > 0 && (
            <span className="rounded-lg bg-black/55 px-2.5 py-1.5 text-[12px] tabular-nums text-white/75">
              {clock(left)}
            </span>
          )}

          {advert.notSkippable ? (
            // No countdown either: a timer that never resolves into a button reads as
            // broken. Say plainly that there is no way past it.
            <span className="rounded-lg bg-black/55 px-3 py-1.5 text-[12.5px] text-white/75">
              Plays in full
            </span>
          ) : remaining > 0 ? (
            <span className="rounded-lg bg-black/55 px-3 py-1.5 text-[12.5px] tabular-nums text-white/75">
              {doneLabel} in {remaining}s
            </span>
          ) : (
            <button
              onClick={onDone}
              className="rounded-lg bg-white/90 px-3 py-1.5 text-[12.5px] font-semibold text-stage-900 transition hover:bg-white"
            >
              {doneLabel}
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
