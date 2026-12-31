import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle, Captions as CaptionsIcon, Loader2, Maximize, Pause, PictureInPicture2, Play,
  RotateCcw, Volume1, Volume2, VolumeX,
} from 'lucide-react'
import { clock } from '../lib/format'
import { cn } from '../lib/cn'
import { usePreferences } from '../store/preferences'

/** Offered in the control bar, in the order the button cycles through them. */
const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 0.75] as const

/** Volume is a property of this device, not of the account, so it lives here. */
const VOLUME_KEY = 'cb.player.volume'

function storedVolume() {
  try {
    const raw = localStorage.getItem(VOLUME_KEY)
    const value = raw === null ? 1 : Number(raw)
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1
  } catch {
    // Private windows and blocked site data throw on access rather than returning null.
    return 1
  }
}

/**
 * Video surface for a lesson. Playback position is reported upward on a timer and on
 * pause/unload, which is what drives server-side progress tracking.
 */
export function LessonPlayer({
  src,
  poster,
  startAt = 0,
  captionsUrl,
  seekTo,
  onProgress,
  onTime,
  onEnded,
  className,
}: {
  src: string
  poster?: string
  startAt?: number
  /** A WebVTT track. Subtitles are off until the reader asks for them. */
  captionsUrl?: string | null
  /**
   * A position to jump to, as `{key, seconds}`. Keyed rather than a bare number so that
   * clicking the same transcript line or note twice still seeks the second time.
   */
  seekTo?: { key: number; seconds: number } | null
  /** Called roughly every 10s of playback, and whenever playback is interrupted. */
  onProgress?: (seconds: number) => void
  /** Every timeupdate tick, for whatever is following along beside the video. */
  onTime?: (seconds: number) => void
  onEnded?: () => void
  className?: string
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(storedVolume)
  const [current, setCurrent] = useState(startAt)
  const [total, setTotal] = useState(0)
  const [ready, setReady] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [failed, setFailed] = useState(false)
  const [pip, setPip] = useState(false)
  const [captionsOn, setCaptionsOn] = useState(false)

  // Set when the video was moved to a saved position, so the move can be explained and
  // undone. Cleared rather than timed out: it is one line of text and it costs nothing
  // to leave until the lesson is actually under way.
  const [resumedFrom, setResumedFrom] = useState<number | null>(null)

  // The saved speed is the *starting* speed. Changing it here is for this sitting only -
  // silently rewriting the user's default from a video control would be a surprise.
  const preferredSpeed = usePreferences((state) => state.preferences?.playbackSpeed)
  const [speed, setSpeed] = useState(1)

  // Nothing resets this state when the lesson changes, and nothing needs to: LearnPage
  // mounts the player with key={lesson.id}, so a new lesson is a new component.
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

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.volume = volume
    try {
      localStorage.setItem(VOLUME_KEY, String(volume))
    } catch {
      // Not being able to remember the volume is not worth failing playback over.
    }
  }, [volume, ready])

  // Seek to the stored position once metadata is available.
  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    const onLoaded = () => {
      setTotal(video.duration || 0)
      if (startAt > 0 && startAt < (video.duration || Infinity)) {
        video.currentTime = startAt
        setResumedFrom(startAt)
      }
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

  // React has no typed props for these two, so they are bound natively. Tracking them
  // from the element rather than from the button keeps the icon honest when the window
  // is closed from the picture-in-picture overlay itself.
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const enter = () => setPip(true)
    const leave = () => setPip(false)
    video.addEventListener('enterpictureinpicture', enter)
    video.addEventListener('leavepictureinpicture', leave)
    return () => {
      video.removeEventListener('enterpictureinpicture', enter)
      video.removeEventListener('leavepictureinpicture', leave)
    }
  }, [])

  // Transcript lines and notes seek by handing a keyed position down rather than by
  // reaching for the element, so the player stays the only thing that touches the media.
  useEffect(() => {
    const video = videoRef.current
    if (!video || !seekTo) return
    video.currentTime = Math.max(0, seekTo.seconds)
    setCurrent(video.currentTime)
    setResumedFrom(null)
  }, [seekTo])

  // Subtitles are driven through the track's mode, not the element's `default` attribute,
  // which only has an effect on the very first load.
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const track = video.textTracks[0]
    if (track) track.mode = captionsOn ? 'showing' : 'hidden'
  }, [captionsOn, captionsUrl, ready])

  const toggle = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) void video.play()
    else video.pause()
  }, [])

  const nudge = useCallback((delta: number) => {
    const video = videoRef.current
    if (!video) return
    video.currentTime = Math.min(video.duration || 0, Math.max(0, video.currentTime + delta))
    setCurrent(video.currentTime)
  }, [])

  const changeVolume = useCallback((next: number) => {
    const value = Math.min(1, Math.max(0, Number(next.toFixed(2))))
    const video = videoRef.current
    setVolume(value)
    // Nudging the volume up off zero is a request to hear it, not just to move a slider.
    if (video && value > 0 && video.muted) {
      video.muted = false
      setMuted(false)
    }
  }, [])

  const toggleMute = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    video.muted = !video.muted
    setMuted(video.muted)
  }, [])

  const togglePip = useCallback(async () => {
    const video = videoRef.current
    if (!video || !document.pictureInPictureEnabled) return
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture()
      else await video.requestPictureInPicture()
    } catch {
      // Refused by the browser - nothing useful to say, and nothing broken.
    }
  }, [])

  /**
   * Shortcuts, bound to the document rather than to the player.
   *
   * Having to click the video before the space bar works is the thing people complain
   * about; the cost is that the handler has to stay out of the way of anything the
   * reader might be typing into, which is what the target check below is for.
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return

      const el = e.target as HTMLElement | null
      const tag = el?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return

      switch (e.key) {
        case ' ':
        case 'k':
        case 'K':
          e.preventDefault()
          toggle()
          break
        case 'ArrowLeft': e.preventDefault(); nudge(-5); break
        case 'ArrowRight': e.preventDefault(); nudge(5); break
        case 'j': case 'J': e.preventDefault(); nudge(-10); break
        case 'l': case 'L': e.preventDefault(); nudge(10); break
        case 'ArrowUp': e.preventDefault(); changeVolume(volume + 0.1); break
        case 'ArrowDown': e.preventDefault(); changeVolume(volume - 0.1); break
        case 'm': case 'M': e.preventDefault(); toggleMute(); break
        case 'f': case 'F': e.preventDefault(); void videoRef.current?.requestFullscreen?.(); break
        case 'p': case 'P': e.preventDefault(); void togglePip(); break
        case 'c': case 'C':
          if (captionsUrl) { e.preventDefault(); setCaptionsOn((v) => !v) }
          break
        default: break
      }
    }

    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [toggle, nudge, changeVolume, toggleMute, togglePip, volume, captionsUrl])

  const seek = (event: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current
    if (!video) return
    video.currentTime = Number(event.target.value)
    setCurrent(video.currentTime)
  }

  const retry = () => {
    setFailed(false)
    setReady(false)
    videoRef.current?.load()
  }

  const progressPct = total > 0 ? (current / total) * 100 : 0
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2

  return (
    <div className={cn('group relative overflow-hidden rounded-2xl bg-stage-900', className)}>
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        playsInline
        /*
          Required for the caption track, not for the video.
          A <track> whose file is on another origin is refused outright unless the media
          element opts into CORS - and the API serves uploads from its own origin, so in
          development every caption file is cross-origin and silently failed to load
          (readyState 3) while the video itself played perfectly well. Both the API and
          the external sample host send the matching headers, so anonymous mode is safe
          for either.
        */
        crossOrigin="anonymous"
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
        onTimeUpdate={(e) => {
          setCurrent(e.currentTarget.currentTime)
          onTime?.(e.currentTarget.currentTime)
        }}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onError={() => {
          setFailed(true)
          setWaiting(false)
        }}
        onEnded={() => {
          setPlaying(false)
          onEnded?.()
        }}
        onClick={toggle}
      >
        {captionsUrl && (
          <track kind="captions" src={captionsUrl} srcLang="en" label="English" default={false} />
        )}
      </video>

      {/* A video that will not load is otherwise a black rectangle with no explanation. */}
      {failed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-stage-900/90 px-6 text-center">
          <AlertTriangle className="h-7 w-7 text-amber-400" aria-hidden />
          <p className="text-[14px] font-medium text-white">This video could not be loaded.</p>
          <p className="max-w-sm text-[13px] text-white/70">
            It may still be processing, or the connection dropped partway through.
          </p>
          <button
            onClick={retry}
            className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5
                       text-[13px] font-medium text-white transition hover:bg-white/20"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Try again
          </button>
        </div>
      )}

      {/* Stalled mid-play. Distinct from paused, which has its own affordance below. */}
      {waiting && !failed && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Loader2 className="h-9 w-9 animate-spin text-white/80" aria-label="Buffering" />
        </div>
      )}

      {/* Centre play affordance while paused */}
      {!playing && ready && !failed && !waiting && (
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

      {/* Says where the video went, and offers the way back. Without it a lesson simply
          begins mid-sentence and the reader has no idea why. */}
      {resumedFrom !== null && !failed && (
        <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-stage-900/80 px-3 py-1.5 text-[12.5px] text-white backdrop-blur">
          <span>Resumed from {clock(resumedFrom)}</span>
          <button
            onClick={() => {
              const video = videoRef.current
              if (video) video.currentTime = 0
              setCurrent(0)
              setResumedFrom(null)
            }}
            className="font-semibold text-amber-300 underline-offset-2 hover:underline"
          >
            Start over
          </button>
          <button
            onClick={() => setResumedFrom(null)}
            aria-label="Dismiss"
            className="text-white/60 transition hover:text-white"
          >
            &times;
          </button>
        </div>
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
          <button
            onClick={toggle}
            aria-label={playing ? 'Pause' : 'Play'}
            title={`${playing ? 'Pause' : 'Play'} (space)`}
            className="rounded-md p-1 hover:bg-white/10"
          >
            {playing ? <Pause className="h-[18px] w-[18px]" /> : <Play className="h-[18px] w-[18px]" />}
          </button>

          {/* The slider reveals itself on hover: it is wanted rarely, and the bar is
              narrow on a laptop once the time and speed are in it. */}
          <div className="group/vol flex items-center">
            <button
              onClick={toggleMute}
              aria-label={muted ? 'Unmute' : 'Mute'}
              title={`${muted ? 'Unmute' : 'Mute'} (m)`}
              className="rounded-md p-1 hover:bg-white/10"
            >
              <VolumeIcon className="h-[18px] w-[18px]" />
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => changeVolume(Number(e.target.value))}
              aria-label="Volume"
              className="ml-1 h-1 w-0 cursor-pointer appearance-none rounded-full opacity-0 outline-none
                         transition-all duration-200 group-hover/vol:w-20 group-hover/vol:opacity-100
                         focus:w-20 focus:opacity-100
                         [&::-webkit-slider-thumb]:h-2.5 [&::-webkit-slider-thumb]:w-2.5
                         [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full
                         [&::-webkit-slider-thumb]:bg-white"
              style={{
                background: `linear-gradient(to right, #fff ${(muted ? 0 : volume) * 100}%, rgba(255,255,255,.25) ${(muted ? 0 : volume) * 100}%)`,
              }}
            />
          </div>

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

          {captionsUrl && (
            <button
              onClick={() => setCaptionsOn((v) => !v)}
              aria-label={captionsOn ? 'Turn subtitles off' : 'Turn subtitles on'}
              aria-pressed={captionsOn}
              title="Subtitles (c)"
              className={cn('ml-auto rounded-md p-1 hover:bg-white/10', captionsOn && 'text-amber-300')}
            >
              <CaptionsIcon className="h-[18px] w-[18px]" />
            </button>
          )}

          {document.pictureInPictureEnabled && (
            <button
              onClick={() => void togglePip()}
              aria-label={pip ? 'Exit picture in picture' : 'Picture in picture'}
              title="Picture in picture (p)"
              className={cn('rounded-md p-1 hover:bg-white/10', !captionsUrl && 'ml-auto', pip && 'text-amber-300')}
            >
              <PictureInPicture2 className="h-[18px] w-[18px]" />
            </button>
          )}

          <button
            onClick={() => void videoRef.current?.requestFullscreen?.()}
            aria-label="Full screen"
            title="Full screen (f)"
            className={cn(
              'rounded-md p-1 hover:bg-white/10',
              !captionsUrl && !document.pictureInPictureEnabled && 'ml-auto',
            )}
          >
            <Maximize className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>
    </div>
  )
}
