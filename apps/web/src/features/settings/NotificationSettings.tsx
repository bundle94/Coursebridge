import { useEffect, useState } from 'react'
import { Bell, BellOff, ShieldAlert } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { toast } from '../../store/toast'
import {
  notificationState, requestNotificationPermission, type NotificationState,
} from '../../lib/notifications'
import { cn } from '../../lib/cn'

/**
 * The browser permission grant, which is separate from wanting the notifications: the
 * switch for that lives with the other preferences, but it cannot do anything until the
 * browser has said yes. Deliberately a conscious action here rather than a prompt on page
 * load, which browsers penalise and users reject.
 */
export function NotificationSettings() {
  const [state, setState] = useState<NotificationState>('default')
  const [asking, setAsking] = useState(false)

  useEffect(() => {
    setState(notificationState())
  }, [])

  const enable = async () => {
    setAsking(true)
    try {
      const result = await requestNotificationPermission()
      setState(result)

      if (result === 'granted') toast.success('This browser can now show notifications.')
      else if (result === 'denied') toast.error('Your browser blocked notifications for this site.')
    } finally {
      setAsking(false)
    }
  }

  // Nothing to ask for and nothing to warn about.
  if (state === 'granted') {
    return (
      <section className="card flex flex-wrap items-center gap-3 p-6">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
          <Bell className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-[16px] font-semibold text-ink">Browser notifications</h2>
            <Badge tone="teal">Allowed</Badge>
          </div>
          <p className="mt-1.5 text-[13.5px] text-ink-muted">
            This browser is allowed to show notifications. Choose which ones below.
          </p>
        </div>
      </section>
    )
  }

  return (
    <section className="card p-6">
      <div className="flex items-start gap-3">
        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sunken text-ink-faint')}>
          <BellOff className="h-5 w-5" />
        </span>

        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[16px] font-semibold text-ink">Browser notifications</h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-muted">
            Needed before CourseBridge can notify you outside the tab - an incoming call, for
            instance. Calls always ring inside the app regardless.
          </p>

          <div className="mt-4">
            {state === 'unsupported' && (
              <p className="text-[13px] text-ink-faint">
                This browser does not support desktop notifications.
              </p>
            )}

            {state === 'default' && (
              <Button size="sm" loading={asking} icon={<Bell className="h-3.5 w-3.5" />} onClick={enable}>
                Allow notifications
              </Button>
            )}

            {state === 'denied' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <p className="text-[13px] leading-relaxed text-amber-900">
                  Your browser is blocking notifications for this site. Re-enable them from the
                  padlock icon in the address bar, then reload this page.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
