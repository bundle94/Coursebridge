import { useEffect, useRef, useState } from 'react'
import { Maximize, Pause, Play, Volume2, VolumeX } from 'lucide-react'
import { clock } from '../lib/format'
import { cn } from '../lib/cn'
import { usePreferences } from '../store/preferences'

/** Offered in the control bar, in the order the button cycles through them. */
const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 0.75] as const

/**
 * Video surface for a lesson. Playback position is reported upward on a timer and on
 * pause/unload, which is what drives server-side progress tracking.
 */
export function LessonPlayer({
  src,
  poster,
  startAt = 0,
  onProgress,
  onEnded,
  className,
}: {
  src: string
  poster?: string
  startAt?: number
  /** Called roughly every 10s of playback, and whenever playback is interrupted. */
  onProgress?: (seconds: number) => void
  onEnded?: () => void
  className?: string
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [current, setCurrent] = useState(startAt)
  const [total, setTotal] = useState(0)
  const [ready, setReady] = useState(false)

  // The saved speed is the *starting* speed. Changing it here is for this sitting only -
  // silently rewriting the user's default from a video control would be a surprise.
  const preferredSpeed = usePreferences((state) => state.preferences?.playbackSpeed)
  const [speed, setSpeed] = useState(1)

  const lastReported = useRef(startAt)
  // Held in a ref so the reporting timers never close over a stale callback.
  const onProgressRef = useRef(onProgress)
  useEffect(() => {
    onProgressRef.current = onProgress
  })

  // Adopt the saved default once preferences arrive, and whenever the source changes.
  useEffect(() => {
    const next = Number(preferredSpeed ?? 1)
    setSpeed(next)
  }, [preferredSpeed, src])

  useEffect(() => {
    const video = videoRef.current
    if (video) video.playbackRate = speed
  }, [speed, ready])

  // Seek to the stored position once metadata is available.
  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    const onLoaded = () => {
      setTotal(video.duration || 0)
      if (startAt > 0 && startAt < (video.duration || Infinity)) video.currentTime = startAt
      setReady(true)
    }

    video.addEventListener('loadedmetadata', onLoaded)
    return () => video.removeEventListener('loadedmetadata', onLoaded)
  }, [startAt, src])

  // Report progress on a cadence rather than on every timeupdate tick.
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => {
      const seconds = Math.floor(videoRef.current?.currentTime ?? 0)
      if (seconds - lastReported.current >= 10) {
        lastReported.current = seconds
        onProgressRef.current?.(seconds)
      }
    }, 5000)
    return () => clearInterval(timer)
  }, [playing])

  // Flush the final position when the component goes away or the tab is hidden.
  useEffect(() => {
    const flush = () => {
      const seconds = Math.floor(videoRef.current?.currentTime ?? 0)
      if (seconds > lastReported.current) {
        lastReported.current = seconds
        onProgressRef.current?.(seconds)
      }
    }
    document.addEventListener('visibilitychange', flush)
    return () => {
      document.removeEventListener('visibilitychange', flush)
      flush()
    }
  }, [])

  const toggle = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) void video.play()
    else video.pause()
  }

  const seek = (event: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current
    if (!video) return
    video.currentTime = Number(event.target.value)
    setCurrent(video.currentTime)
  }

  const progressPct = total > 0 ? (current / total) * 100 : 0

  return (
    <div className={cn('group relative overflow-hidden rounded-2xl bg-stage-900', className)}>
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        playsInline
        // Fetch the index and nothing else until someone presses play. Opening a course
        // with five lessons should cost five sets of headers, not five videos. The browser
        // then pulls the rest in ranges as it plays, which only works because uploads are
        // rewritten with their moov atom at the front.
        preload="metadata"
        className="aspect-video w-full bg-stage-900"
        onPlay={() => setPlaying(true)}
        onPause={() => {
          setPlaying(false)
          const seconds = Math.floor(videoRef.current?.currentTime ?? 0)
          lastReported.current = seconds
          onProgressRef.current?.(seconds)
        }}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onEnded={() => {
          setPlaying(false)
          onEnded?.()
        }}
        onClick={toggle}
      />

      {/* Centre play affordance while paused */}
      {!playing && ready && (
        <button
          onClick={toggle}
          aria-label="Play"
          className="absolute inset-0 flex items-center justify-center bg-stage-900/30 transition hover:bg-stage-900/40"
        >
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/95 shadow-lift transition group-hover:scale-105">
            <Play className="ml-1 h-6 w-6 text-teal-700" fill="currentColor" />
          </span>
        </button>
      )}

      {/* Control bar */}
      <div
        className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-stage-900 via-stage-900/80 to-transparent
                   px-4 pb-3 pt-10 opacity-0 transition-opacity duration-200
                   group-hover:opacity-100 focus-within:opacity-100"
        style={{ opacity: playing ? undefined : 1 }}
      >
        <input
          type="range"
          min={0}
          max={total || 0}
          step={1}
          value={current}
          onChange={seek}
          aria-label="Seek"
          className="h-1 w-full cursor-pointer appearance-none rounded-full outline-none
                     [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3
                     [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full
                     [&::-webkit-slider-thumb]:bg-amber-400"
          style={{
            background: `linear-gradient(to right, #E59B3E ${progressPct}%, rgba(255,255,255,.25) ${progressPct}%)`,
          }}
        />

        <div className="mt-2 flex items-center gap-3 text-white">
          <button onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className="rounded-md p-1 hover:bg-white/10">
            {playing ? <Pause className="h-[18px] w-[18px]" /> : <Play className="h-[18px] w-[18px]" />}
          </button>

          <button
            onClick={() => {
              const video = videoRef.current
              if (!video) return
              video.muted = !video.muted
              setMuted(video.muted)
            }}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="rounded-md p-1 hover:bg-white/10"
          >
            {muted ? <VolumeX className="h-[18px] w-[18px]" /> : <Volume2 className="h-[18px] w-[18px]" />}
          </button>

          <span className="text-[12.5px] tabular-nums text-white/80">
            {clock(current)} / {clock(total)}
          </span>

          <button
            onClick={() => setSpeed((s) => SPEEDS[(SPEEDS.indexOf(s as 1) + 1) % SPEEDS.length]!)}
            aria-label={`Playback speed, currently ${speed} times`}
            title="Playback speed"
            className="rounded-md px-1.5 py-1 text-[12.5px] font-semibold tabular-nums hover:bg-white/10"
          >
            {speed}&times;
          </button>

          <button
            onClick={() => void videoRef.current?.requestFullscreen?.()}
            aria-label="Full screen"
            className="ml-auto rounded-md p-1 hover:bg-white/10"
          >
            <Maximize className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>
    </div>
  )
}
