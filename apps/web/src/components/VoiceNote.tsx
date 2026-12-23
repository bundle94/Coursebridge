import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { clock } from '../lib/format'
import { cn } from '../lib/cn'

/**
 * Playback for a chat voice note. The waveform is decorative but deterministic per
 * message, so a clip looks the same every time it is rendered.
 */
export function VoiceNote({
  url,
  seconds,
  seed,
  tone = 'light',
}: {
  url: string
  seconds?: number | null
  seed: string
  tone?: 'light' | 'dark'
}) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [total, setTotal] = useState(seconds ?? 0)

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    const onMeta = () => Number.isFinite(audio.duration) && setTotal(audio.duration)
    audio.addEventListener('loadedmetadata', onMeta)
    return () => audio.removeEventListener('loadedmetadata', onMeta)
  }, [])

  const bars = Array.from({ length: 34 }, (_, i) => {
    const hash = [...seed].reduce((acc, c) => acc + c.charCodeAt(0), i * 17)
    return 28 + ((hash * 31) % 68)
  })

  const progress = total > 0 ? position / total : 0

  const toggle = () => {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) void audio.play()
    else audio.pause()
  }

  return (
    <div className="flex items-center gap-3">
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false)
          setPosition(0)
        }}
        onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
      />

      <button
        onClick={toggle}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition',
          tone === 'dark' ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-teal-600 text-white hover:bg-teal-700',
        )}
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" fill="currentColor" />}
      </button>

      <div className="flex h-8 flex-1 items-center gap-[2px]" aria-hidden>
        {bars.map((height, index) => {
          const filled = index / bars.length <= progress
          return (
            <span
              key={index}
              className={cn(
                'w-[3px] shrink-0 rounded-full transition-colors',
                tone === 'dark'
                  ? filled ? 'bg-white' : 'bg-white/35'
                  : filled ? 'bg-teal-600' : 'bg-teal-600/25',
              )}
              style={{ height: `${height}%` }}
            />
          )
        })}
      </div>

      <span
        className={cn(
          'shrink-0 text-[12px] tabular-nums',
          tone === 'dark' ? 'text-white/70' : 'text-ink-faint',
        )}
      >
        {clock(playing || position > 0 ? position : total)}
      </span>
    </div>
  )
}
