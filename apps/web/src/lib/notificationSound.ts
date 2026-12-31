/**
 * The short tone played when a message arrives.
 *
 * Synthesised rather than loaded from a file: it is two notes, and an audio asset would
 * mean a request, a cache entry and a binary in the repository for something describable
 * in a dozen lines. It also means the sound can never half-load and play late.
 *
 * The context is created on first use, not at import: browsers refuse to start one
 * before a user gesture, and an AudioContext made at page load sits in "suspended"
 * forever on Safari.
 */
let context: AudioContext | null = null

function ensureContext(): AudioContext | null {
  try {
    context ??= new AudioContext()
    // Autoplay policy parks the context until the page has been interacted with.
    if (context.state === 'suspended') void context.resume()
    return context
  } catch {
    // No Web Audio at all. A missing sound is not worth an error.
    return null
  }
}

/** Two soft notes, quiet enough to sit under a conversation rather than interrupt it. */
export function playMessageTone() {
  const ctx = ensureContext()
  if (!ctx || ctx.state !== 'running') return

  const now = ctx.currentTime
  const notes = [
    { hz: 660, at: 0 },
    { hz: 880, at: 0.11 },
  ]

  for (const note of notes) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'sine'
    osc.frequency.value = note.hz

    // An envelope rather than a flat level: a square-edged tone clicks on both ends.
    const start = now + note.at
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(0.09, start + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18)

    osc.connect(gain).connect(ctx.destination)
    osc.start(start)
    osc.stop(start + 0.2)
  }
}
