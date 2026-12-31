import { useEffect, useMemo, useState } from 'react'
import { Globe, Lock, Mail, PlayCircle } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Switch } from '../../components/ui/Switch'
import { BlockedPeople } from './BlockedPeople'
import { Select } from '../../components/ui/Select'
import { Skeleton } from '../../components/ui/Skeleton'
import { ReviewVisibilityField } from './ReviewVisibilityField'
import { accountApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { useAuth } from '../../store/auth'
import { usePreferences } from '../../store/preferences'
import type { UserPreferences } from '../../lib/types'

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const

/** Zones the browser knows about, falling back to a short list on older engines. */
function timeZones(): string[] {
  const supported = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf
  if (supported) {
    try {
      return supported('timeZone')
    } catch {
      /* fall through */
    }
  }
  return ['UTC', 'Europe/Dublin', 'Europe/London', 'America/New_York', 'Africa/Lagos']
}

/**
 * Everything in Settings that is a stored preference rather than an account action:
 * privacy, notification email, and playback. Saved as one object, so the user makes
 * several changes and commits them together.
 */
export function PreferencesPanel() {
  const { user } = useAuth()
  const { preferences, load, apply } = usePreferences()

  const [prefs, setPrefs] = useState<UserPreferences | null>(null)
  const [saved, setSaved] = useState<UserPreferences | null>(null)
  const [saving, setSaving] = useState(false)

  const zones = useMemo(() => timeZones(), [])
  const browserZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, [])

  useEffect(() => {
    void load()
  }, [load])

  // Seed the form from the store the first time it arrives, then leave edits alone.
  useEffect(() => {
    if (!preferences) return
    setPrefs((current) => current ?? preferences)
    setSaved((current) => current ?? preferences)
  }, [preferences])

  if (!user) return null

  if (!prefs || !saved) {
    return (
      <section className="card space-y-3 p-6">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
      </section>
    )
  }

  const set = <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) =>
    setPrefs((current) => (current ? { ...current, [key]: value } : current))

  const dirty = JSON.stringify(prefs) !== JSON.stringify(saved)

  const save = async () => {
    setSaving(true)
    try {
      const result = await accountApi.savePreferences(prefs)
      setPrefs(result)
      setSaved(result)
      apply(result)
      toast.success('Preferences saved.')
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  const isCreator = user.role === 'Creator'

  return (
    <div className="space-y-6">
      {/* ---------------- Privacy ---------------- */}
      <section className="card p-6">
        <SectionHead
          icon={<Lock className="h-5 w-5" />}
          title="Privacy"
          description="What other people on CourseBridge can see about you, and who can reach you."
        />

        <div className="mt-5 space-y-5">
          <ReviewVisibilityField
            value={prefs.reviewVisibility}
            onChange={(next) => set('reviewVisibility', next)}
            fullName={user.fullName}
            avatarUrl={user.avatarUrl}
          />

          <div className="space-y-4 border-t border-line pt-5">
            <Switch
              checked={prefs.showProfilePublicly}
              onChange={(next) => set('showProfilePublicly', next)}
              label="Show my headline on course pages"
              description="Turn this off to keep your headline and photo to yourself. Your name still appears on courses you created."
            />

            <Switch
              checked={prefs.availableForMessages}
              onChange={(next) => set('availableForMessages', next)}
              label="Accept direct messages"
              description={
                isCreator
                  ? 'When off, enrolled students see that your inbox is closed instead of a message box.'
                  : 'When off, creators cannot start a new conversation with you.'
              }
            />
          </div>

          <BlockedPeople />
        </div>
      </section>

      {/* ---------------- Email ---------------- */}
      <section className="card p-6">
        <SectionHead
          icon={<Mail className="h-5 w-5" />}
          title="Email notifications"
          description="Email reaches you when the app is closed. Security email - password and address changes - is always sent."
        />

        <div className="mt-5 space-y-4">
          <Switch
            checked={prefs.notifyDesktopCalls}
            onChange={(next) => set('notifyDesktopCalls', next)}
            label="Desktop notification for incoming calls"
            description="Only when CourseBridge is in another tab or behind another window."
          />

          <Switch
            checked={prefs.soundOnNewMessage}
            onChange={(next) => set('soundOnNewMessage', next)}
            label="Sound when a message arrives"
            description="A short tone while you have CourseBridge open, wherever you are in it. Never for your own messages."
          />

          <Switch
            checked={prefs.emailOnNewMessage}
            onChange={(next) => set('emailOnNewMessage', next)}
            label="New direct message"
            description="Only when the app cannot reach you: you have no CourseBridge tab open, and you have not already been emailed about that conversation in the last 30 minutes."
          />

          {isCreator ? (
            <>
              <Switch
                checked={prefs.emailOnCourseDecision}
                onChange={(next) => set('emailOnCourseDecision', next)}
                label="A course of mine is approved or returned"
                description="Strongly recommended - this is how you find out a submission needs work."
              />
              <Switch
                checked={prefs.emailOnNewCourseReview}
                onChange={(next) => set('emailOnNewCourseReview', next)}
                label="A student reviews one of my courses"
              />
            </>
          ) : (
            <Switch
              checked={prefs.emailOnLiveClassScheduled}
              onChange={(next) => set('emailOnLiveClassScheduled', next)}
              label="A class is scheduled on a course I am taking"
              description="Sent the moment a creator schedules a class on a course you are enrolled in, with the start time in your own time zone. There is no second email when it begins."
            />
          )}
        </div>
      </section>

      {/* ---------------- Playback ---------------- */}
      <section className="card p-6">
        <SectionHead
          icon={<PlayCircle className="h-5 w-5" />}
          title="Playback"
          description="Applied to every lesson video, on whichever device you are signed in to."
        />

        <div className="mt-5 space-y-5">
          <div>
            <span className="label">Default speed</span>
            <div
              role="radiogroup"
              aria-label="Default playback speed"
              className="mt-1.5 flex flex-wrap items-center gap-1 rounded-xl border border-line bg-surface p-1"
            >
              {SPEEDS.map((speed) => (
                <button
                  key={speed}
                  type="button"
                  role="radio"
                  aria-checked={Number(prefs.playbackSpeed) === speed}
                  onClick={() => set('playbackSpeed', speed)}
                  className={
                    Number(prefs.playbackSpeed) === speed
                      ? 'rounded-lg bg-teal-600 px-3 py-1.5 text-[13px] font-medium text-white shadow-sm'
                      : 'rounded-lg px-3 py-1.5 text-[13px] font-medium text-ink-muted transition hover:bg-sunken'
                  }
                >
                  {speed}&times;
                </button>
              ))}
            </div>
          </div>

          <Switch
            checked={prefs.autoplayNextLesson}
            onChange={(next) => set('autoplayNextLesson', next)}
            label="Play the next lesson automatically"
            description="Starts the next lesson a few seconds after one finishes."
          />
        </div>
      </section>

      {/* ---------------- Time zone ---------------- */}
      <section className="card p-6">
        <SectionHead
          icon={<Globe className="h-5 w-5" />}
          title="Time zone"
          description="Class times are written in this zone, in the app and in the email we send you."
        />

        <div className="mt-5">
          <span className="label">Your time zone</span>
          <Select
            id="tz"
            ariaLabel="Your time zone"
            align="left"
            full
            value={prefs.timeZoneId}
            onChange={(zone) => set('timeZoneId', zone)}
            options={[
              // A zone the browser does not list - set on another device, say - stays
              // selectable rather than silently resetting to the first entry.
              ...(zones.includes(prefs.timeZoneId)
                ? []
                : [{ value: prefs.timeZoneId, label: prefs.timeZoneId }]),
              ...zones.map((zone) => ({ value: zone, label: zone.replace(/_/g, ' ') })),
            ]}
          />

          {browserZone && browserZone !== prefs.timeZoneId && (
            <button
              type="button"
              onClick={() => set('timeZoneId', browserZone)}
              className="mt-2 text-[13px] font-medium text-teal-700 underline-offset-2 hover:underline"
            >
              Use {browserZone.replace(/_/g, ' ')}, detected from this device
            </button>
          )}
        </div>
      </section>

      {/* Sticky enough to be obvious without floating over the content. */}
      <div className="flex items-center justify-end gap-4 pb-6">
        {dirty && <span className="text-[13px] text-ink-faint">You have unsaved changes.</span>}
        <Button onClick={save} loading={saving} disabled={!dirty}>
          Save preferences
        </Button>
      </div>
    </div>
  )
}

function SectionHead({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode
  title: string
  description: string
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sunken text-ink-muted">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-[16px] font-semibold text-ink">{title}</h2>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-muted">{description}</p>
      </div>
    </div>
  )
}
