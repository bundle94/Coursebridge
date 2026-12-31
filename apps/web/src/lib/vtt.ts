/** One line of a caption track: when it is said, and what is said. */
export interface Cue {
  start: number
  end: number
  text: string
}

/** "00:01:02.500" or "01:02.500" - the hour is optional in WebVTT. */
function toSeconds(stamp: string): number {
  const parts = stamp.trim().split(':').map(Number)
  if (parts.some(Number.isNaN)) return NaN
  if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!
  if (parts.length === 2) return parts[0]! * 60 + parts[1]!
  return NaN
}

/**
 * Reads a WebVTT file into cues.
 *
 * The browser already parses the track for the subtitle overlay, but it will not hand
 * the cues back reliably across browsers until the track has loaded and been made
 * active - and a transcript needs them whether or not subtitles are switched on. Parsing
 * the file ourselves is a dozen lines and removes that dependency entirely.
 *
 * Deliberately lenient: anything it cannot read is skipped rather than thrown, because a
 * slightly malformed track should still produce a usable transcript.
 */
export function parseVtt(source: string): Cue[] {
  const cues: Cue[] = []

  // Blocks are separated by a blank line; \r\n is normalised first so a file authored on
  // Windows does not leave a stray return on the end of every caption.
  for (const block of source.replace(/\r\n/g, '\n').split(/\n{2,}/)) {
    const lines = block.split('\n').filter((l) => l.trim() !== '')
    if (lines.length === 0) continue

    // An optional cue identifier may sit above the timing line.
    const timingIndex = lines.findIndex((l) => l.includes('-->'))
    if (timingIndex === -1) continue

    const [from, to] = lines[timingIndex]!.split('-->')
    if (!from || !to) continue

    const start = toSeconds(from)
    // Anything after the end stamp is cue settings (align, position); drop it.
    const end = toSeconds(to.trim().split(/\s+/)[0] ?? '')
    if (Number.isNaN(start) || Number.isNaN(end)) continue

    const text = lines
      .slice(timingIndex + 1)
      // Inline markup such as <v Speaker> or <i> is not wanted in a reading view.
      .map((l) => l.replace(/<[^>]+>/g, '').trim())
      .join(' ')
      .trim()

    if (text) cues.push({ start, end, text })
  }

  return cues
}
