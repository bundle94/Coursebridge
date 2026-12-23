import { useEffect, useState } from 'react'

/** Tracks the OS "reduce motion" setting, and keeps tracking it if the user changes it. */
export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  return reduced
}

/**
 * Drives a chart's grow-in animation.
 *
 * Returns false for one painted frame so marks start collapsed, then true so CSS
 * transitions carry them to their real size. Re-runs whenever `key` changes, which is how
 * switching the time range or the plotted series replays the animation.
 *
 * When the viewer asks for reduced motion it returns true immediately: the chart simply
 * appears at its final size, with no transition to sit through.
 */
export function useChartEntrance(key: string) {
  const reduced = usePrefersReducedMotion()
  const [entered, setEntered] = useState(reduced)

  useEffect(() => {
    if (reduced) {
      setEntered(true)
      return
    }

    setEntered(false)
    // Two frames: the first paints the collapsed state, the second starts the transition.
    // One frame is not enough - the browser batches both styles into a single paint and
    // nothing animates.
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setEntered(true))
    })

    return () => {
      cancelAnimationFrame(first)
      cancelAnimationFrame(second)
    }
  }, [key, reduced])

  return { entered, reduced }
}
