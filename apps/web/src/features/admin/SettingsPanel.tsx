import { useEffect, useMemo, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { Skeleton } from '../../components/ui/Skeleton'
import { Switch } from '../../components/ui/Switch'
import { configApi } from '../../api/endpoints'
import { useAuth } from '../../store/auth'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { relativeTime } from '../../lib/format'
import { cn } from '../../lib/cn'
import type { PlatformSetting } from '../../lib/types'

/** Operational thresholds, rendered from the catalogue the API publishes. */
export function SettingsPanel() {
  const me = useAuth((s) => s.user)
  const [settings, setSettings] = useState<PlatformSetting[] | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<string | null>(null)

  const load = () => {
    void configApi
      .settings()
      .then((rows) => {
        setSettings(rows)
        setDrafts(Object.fromEntries(rows.map((r) => [r.key, String(r.value)])))
      })
      .catch(() => setSettings([]))
  }

  useEffect(load, [])

  const groups = useMemo(() => {
    const on = new Set((settings ?? []).filter((s) => s.value === 1).map((s) => s.key))

    const byGroup = new Map<string, PlatformSetting[]>()
    for (const s of settings ?? []) {
      // A setting that hangs off a toggle is only shown while that toggle is on - an
      // interval for a prompt nobody can close is a knob wired to nothing.
      if (s.dependsOn && !on.has(s.dependsOn)) continue
      byGroup.set(s.group, [...(byGroup.get(s.group) ?? []), s])
    }
    return [...byGroup.entries()]
  }, [settings])

  const save = async (setting: PlatformSetting, raw: string) => {
    const value = Number(raw)
    if (!Number.isFinite(value)) {
      toast.error(`${setting.label} must be a number.`)
      return
    }
    if (value < setting.min || value > setting.max) {
      toast.error(`${setting.label} must be between ${setting.min} and ${setting.max}.`)
      return
    }
    if (value === setting.value) return

    setSaving(setting.key)
    try {
      const result = await configApi.setSetting(setting.key, value)
      toast.success(`${setting.label} saved.`)
      // Patch the audit line too, so the change is acknowledged without a reload.
      setSettings((rows) =>
        rows?.map((r) =>
          r.key === setting.key
            ? {
                ...r,
                value: result.value,
                updatedAt: new Date().toISOString(),
                updatedBy: me?.fullName ?? r.updatedBy,
              }
            : r,
        ) ?? rows,
      )
      setDrafts((d) => ({ ...d, [setting.key]: String(result.value) }))
    } catch (err) {
      toast.error(toApiError(err).message)
      setDrafts((d) => ({ ...d, [setting.key]: String(setting.value) }))
    } finally {
      setSaving(null)
    }
  }

  if (settings === null) return <Skeleton className="h-96 w-full rounded-2xl" />

  return (
    <div className="space-y-5">
      {groups.map(([group, rows]) => (
        <section key={group} className="card overflow-hidden">
          <h3 className="border-b border-line bg-canvas px-5 py-3 font-display text-[14px] font-semibold text-ink">
            {group}
          </h3>

          <ul>
            {rows.map((setting) => {
              const draft = drafts[setting.key] ?? String(setting.value)
              const dirty = Number(draft) !== setting.value
              const changed = setting.value !== setting.default

              return (
                <li
                  key={setting.key}
                  className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-3.5 last:border-0"
                >
                  <div className="min-w-[220px] flex-1">
                    <p className="text-[14px] font-medium text-ink">{setting.label}</p>
                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-faint">
                      {setting.description}
                    </p>
                    {setting.updatedBy && (
                      <p className="mt-1 text-[11.5px] text-ink-faint">
                        Changed by {setting.updatedBy} {relativeTime(setting.updatedAt!)}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {setting.kind === 'Toggle' ? (
                      <Switch
                        checked={setting.value === 1}
                        onChange={(next) => void save(setting, next ? '1' : '0')}
                        ariaLabel={setting.label}
                        disabled={saving === setting.key}
                      />
                    ) : (
                      <>
                    {changed && (
                      <button
                        onClick={() => void save(setting, String(setting.default))}
                        title={`Reset to ${setting.default}`}
                        aria-label={`Reset ${setting.label} to its default`}
                        className="rounded-lg p-1.5 text-ink-faint transition hover:bg-sunken hover:text-ink"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <input
                      type="number"
                      min={setting.min}
                      max={setting.max}
                      value={draft}
                      onChange={(e) => setDrafts((d) => ({ ...d, [setting.key]: e.target.value }))}
                      onBlur={() => dirty && void save(setting, draft)}
                      onKeyDown={(e) => e.key === 'Enter' && void save(setting, draft)}
                      aria-label={setting.label}
                      className={cn(
                        'field h-9 w-24 text-right tabular-nums',
                        dirty && 'border-amber-400',
                        saving === setting.key && 'opacity-50',
                      )}
                    />
                    <span className="w-8 text-[12.5px] text-ink-faint">{setting.unit ?? ''}</span>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ))}

      <p className="text-[12.5px] text-ink-faint">
        Values are clamped to their allowed range. Press Enter or click away to save; the arrow
        resets a setting to its default.
      </p>
    </div>
  )
}
