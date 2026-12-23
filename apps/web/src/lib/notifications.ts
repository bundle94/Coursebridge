/**
 * Thin wrapper over the Notification API for incoming calls.
 *
 * Two rules shape this:
 *  - Permission is never requested on page load. Browsers penalise that and users reject it.
 *    It is asked for from a deliberate action in Settings instead.
 *  - A notification only fires when the page is not actually being looked at. The in-app
 *    prompt already covers a visible tab; doubling up is noise.
 */

const PREFERENCE_KEY = 'cb:call-notifications'

export type NotificationState = 'unsupported' | 'default' | 'granted' | 'denied'

export const notificationState = (): NotificationState => {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  return Notification.permission as NotificationState
}

/**
 * The user's own on/off switch, separate from the browser grant: they may want
 * notifications off without revoking permission entirely. Defaults to on once granted.
 */
export const notificationsEnabled = (): boolean => {
  try {
    return localStorage.getItem(PREFERENCE_KEY) !== 'off'
  } catch {
    return true
  }
}

export const setNotificationsEnabled = (enabled: boolean) => {
  try {
    localStorage.setItem(PREFERENCE_KEY, enabled ? 'on' : 'off')
  } catch {
    // Private mode or blocked storage: the preference just will not persist.
  }
}

export const requestNotificationPermission = async (): Promise<NotificationState> => {
  if (!('Notification' in window)) return 'unsupported'
  if (Notification.permission !== 'default') return Notification.permission as NotificationState

  try {
    return (await Notification.requestPermission()) as NotificationState
  } catch {
    return Notification.permission as NotificationState
  }
}

/** True when the user cannot currently see the page, so an OS notification is warranted. */
export const pageIsHidden = () =>
  typeof document !== 'undefined' && (document.visibilityState === 'hidden' || !document.hasFocus())

export interface CallNotificationHandle {
  close: () => void
}

export function showCallNotification({
  callerName,
  onClick,
}: {
  callerName: string
  onClick: () => void
}): CallNotificationHandle | null {
  if (notificationState() !== 'granted' || !notificationsEnabled()) return null

  try {
    const notification = new Notification(`${callerName} is calling`, {
      body: 'Incoming video call on CourseBridge',
      icon: '/favicon.svg',
      // Replaces any previous call notification rather than stacking them.
      tag: 'coursebridge-incoming-call',
      requireInteraction: true,
      silent: false,
    })

    notification.onclick = () => {
      window.focus()
      notification.close()
      onClick()
    }

    return { close: () => notification.close() }
  } catch {
    // Some browsers throw when constructing notifications outside a service worker.
    return null
  }
}
