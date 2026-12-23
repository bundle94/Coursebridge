/**
 * Synthesised ringtone. Generated with the Web Audio API rather than shipped as an audio
 * file, so there is no asset to load, nothing to cache-bust, and it works offline.
 *
 * Browsers block audio until the page has had a user gesture. Every entry point is
 * therefore failure-tolerant: if the context will not start, the call still rings
 * visually and nothing throws.
 */
export class Ringtone {
  private context: AudioContext | null = null
  private loop: number | null = null
  private stopped = true

  /** One double-beep, the familiar "ring ring" shape. */
  private pulse(startAt: number) {
    const ctx = this.context
    if (!ctx) return

    const tones = [
      { frequency: 880, offset: 0 },
      { frequency: 660, offset: 0.42 },
    ]

    for (const tone of tones) {
      const oscillator = ctx.createOscillator()
      const gain = ctx.createGain()

      oscillator.type = 'sine'
      oscillator.frequency.value = tone.frequency

      const begin = startAt + tone.offset
      const end = begin + 0.34

      // Short fades at both ends; a square-edged envelope clicks audibly.
      gain.gain.setValueAtTime(0, begin)
      gain.gain.linearRampToValueAtTime(0.16, begin + 0.03)
      gain.gain.setValueAtTime(0.16, end - 0.06)
      gain.gain.linearRampToValueAtTime(0, end)

      oscillator.connect(gain).connect(ctx.destination)
      oscillator.start(begin)
      oscillator.stop(end + 0.02)
    }
  }

  /**
   * Creates and resumes the audio context ahead of time. Browsers only allow audio after
   * the page has had a user gesture, so this is called from the first click or keypress:
   * by the time a call arrives the context is already running and the ring is audible.
   */
  async prime() {
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return
      this.context ??= new Ctor()
      if (this.context.state === 'suspended') await this.context.resume()
    } catch {
      // Nothing to do: start() degrades to a silent, visual-only ring.
    }
  }

  async start() {
    if (!this.stopped) return
    this.stopped = false

    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return

      this.context ??= new Ctor()
      if (this.context.state === 'suspended') await this.context.resume()

      const ring = () => {
        if (this.stopped || !this.context) return
        this.pulse(this.context.currentTime + 0.05)
      }

      ring()
      this.loop = window.setInterval(ring, 3000)
    } catch {
      // Autoplay blocked, or no audio device. The visual prompt still appears.
      this.stopped = true
    }
  }

  /** Stops ringing but keeps the primed context, so the next call rings immediately. */
  stop() {
    this.stopped = true
    if (this.loop !== null) {
      window.clearInterval(this.loop)
      this.loop = null
    }
  }

  /** Releases the audio device. Call on unmount, not between rings. */
  dispose() {
    this.stop()
    void this.context?.close().catch(() => undefined)
    this.context = null
  }
}

/**
 * Flashes a message in the browser tab title and restores the original on stop, so a
 * backgrounded tab still signals an incoming call.
 */
export class TitleFlasher {
  private original = ''
  private timer: number | null = null

  start(message: string) {
    if (this.timer !== null) return
    this.original = document.title
    let showing = false
    this.timer = window.setInterval(() => {
      document.title = showing ? this.original : message
      showing = !showing
    }, 900)
  }

  stop() {
    if (this.timer !== null) {
      window.clearInterval(this.timer)
      this.timer = null
    }
    if (this.original) document.title = this.original
  }
}
