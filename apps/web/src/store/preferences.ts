import { create } from 'zustand'
import { accountApi } from '../api/endpoints'
import { setNotificationsEnabled } from '../lib/notifications'
import type { UserPreferences } from '../lib/types'

/**
 * The signed-in user's own settings, loaded once per session.
 *
 * Several unrelated screens read these - the lesson player wants the playback speed, class
 * listings want the time zone, the ringer wants the call switch - so they live in one store
 * rather than being fetched per page.
 */
export const DEFAULT_PREFERENCES: UserPreferences = {
  timeZoneId: 'UTC',
  reviewVisibility: 'FullName',
  showProfilePublicly: true,
  availableForMessages: true,
  notifyDesktopCalls: true,
  emailOnNewMessage: true,
  emailOnCourseDecision: true,
  emailOnNewCourseReview: true,
  emailOnLiveClassScheduled: true,
  playbackSpeed: 1,
  autoplayNextLesson: true,
  soundOnNewMessage: true,
}

interface PreferenceState {
  /** Null until the first load settles. Readers should fall back to the defaults. */
  preferences: UserPreferences | null
  loading: boolean
  load: () => Promise<void>
  /** Called by the settings page after a successful save, so every reader updates at once. */
  apply: (next: UserPreferences) => void
  clear: () => void
}

export const usePreferences = create<PreferenceState>((set, get) => ({
  preferences: null,
  loading: false,

  load: async () => {
    if (get().loading || get().preferences) return

    set({ loading: true })
    try {
      const loaded = await accountApi.preferences()
      set({ preferences: loaded })

      // The ringer checks this synchronously on every page, so mirror it locally.
      setNotificationsEnabled(loaded.notifyDesktopCalls)
    } catch {
      // Not worth surfacing: every reader already falls back to the defaults.
    } finally {
      set({ loading: false })
    }
  },

  apply: (next) => {
    set({ preferences: next })
    setNotificationsEnabled(next.notifyDesktopCalls)
  },

  clear: () => set({ preferences: null, loading: false }),
}))

/** Preferences with the defaults filled in, for readers that cannot wait for the load. */
export function preferencesOrDefault(): UserPreferences {
  return usePreferences.getState().preferences ?? DEFAULT_PREFERENCES
}
