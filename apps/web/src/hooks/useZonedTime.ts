import { useCallback } from 'react'
import { usePreferences } from '../store/preferences'
import { dateTimeIn } from '../lib/format'

/**
 * A date formatter bound to the user's chosen time zone.
 *
 * A hook rather than a bare function so the pages that show appointment times re-render
 * when the preference loads or changes - a class time rendered in the wrong zone is worse
 * than no time at all.
 */
export function useZonedTime() {
  const timeZone = usePreferences((state) => state.preferences?.timeZoneId)

  const format = useCallback((iso: string) => dateTimeIn(iso, timeZone), [timeZone])

  return { timeZone, format }
}
