import { useEffect, useMemo, useState } from 'react'
import { Info, Lock } from 'lucide-react'
import { Skeleton } from '../../components/ui/Skeleton'
import { configApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { cn } from '../../lib/cn'
import { Select } from '../../components/ui/Select'
import type { PermissionRow, SubscriptionTier, UserRole } from '../../lib/types'

const ROLES: UserRole[] = ['Student', 'Creator', 'Admin']
const CHOICES: { value: SubscriptionTier | null; label: string }[] = [
  { value: null, label: '—' },
  { value: 'Free', label: 'Free' },
  { value: 'Pro', label: 'Pro' },
  { value: 'Ultimate', label: 'Ultimate' },
]

/** Admins must not be able to lock themselves out of this screen. */
const LOCKED = new Set(['ManageSubscriptions', 'ManageUsers'])

/**
 * The role-and-tier grid. Each cell is the lowest plan that grants that capability to that
 * role, or a dash for "never". This used to be a compiled-in array.
 */
export function PermissionsPanel() {
  const [rows, setRows] = useState<PermissionRow[] | null>(null)
  const [catalogue, setCatalogue] = useState<{ permission: string; group: string; label: string }[]>([])
  const [saving, setSaving] = useState<string | null>(null)

  const load = () => {
    void configApi.permissions().then(setRows).catch(() => setRows([]))
  }

  useEffect(() => {
    load()
    void configApi.permissionCatalogue().then(setCatalogue).catch(() => setCatalogue([]))
  }, [])

  const grouped = useMemo(() => {
    const byGroup = new Map<string, { permission: string; label: string }[]>()
    for (const entry of catalogue) {
      const list = byGroup.get(entry.group) ?? []
      list.push({ permission: entry.permission, label: entry.label })
      byGroup.set(entry.group, list)
    }
    return [...byGroup.entries()]
  }, [catalogue])

  const tierFor = (role: UserRole, permission: string): SubscriptionTier | null =>
    rows?.find((r) => r.role === role && r.permission === permission)?.minimumTier ?? null

  const change = async (role: UserRole, permission: string, tier: SubscriptionTier | null) => {
    const cellKey = `${role}:${permission}`
    setSaving(cellKey)
    try {
      await configApi.setPermission(role, permission, tier)
      // Optimistically patch rather than refetch the whole grid on every cell edit.
      setRows((current) => {
        const without = (current ?? []).filter((r) => !(r.role === role && r.permission === permission))
        if (tier === null) return without
        const existing = current?.find((r) => r.permission === permission)
        return [
          ...without,
          {
            role,
            permission: permission as PermissionRow['permission'],
            label: existing?.label ?? permission,
            group: existing?.group ?? '',
            minimumTier: tier,
          },
        ]
      })
    } catch (err) {
      toast.error(toApiError(err).message)
      load()
    } finally {
      setSaving(null)
    }
  }

  if (rows === null || catalogue.length === 0) {
    return <Skeleton className="h-96 w-full rounded-2xl" />
  }

  return (
    <>
      <div className="mb-4 flex items-start gap-3 rounded-2xl border border-teal-200 bg-teal-50/60 px-5 py-4">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
        <p className="text-[13.5px] leading-relaxed text-teal-900">
          Each cell is the lowest plan that unlocks that capability for that role; a dash means
          never. Changes reach people already signed in when their session token next refreshes,
          within about fifteen minutes.
        </p>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left">
            <thead>
              <tr className="border-b border-line bg-canvas">
                <th className="px-5 py-3 text-[12px] font-semibold uppercase tracking-wide text-ink-faint">
                  Capability
                </th>
                {ROLES.map((role) => (
                  <th
                    key={role}
                    className="w-40 px-5 py-3 text-[12px] font-semibold uppercase tracking-wide text-ink-faint"
                  >
                    {role}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {grouped.map(([group, entries]) => (
                <>
                  <tr key={group} className="border-b border-line bg-sunken/50">
                    <td
                      colSpan={4}
                      className="px-5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint"
                    >
                      {group}
                    </td>
                  </tr>

                  {entries.map((entry) => (
                    <tr key={entry.permission} className="border-b border-line last:border-0">
                      <td className="px-5 py-2.5 text-[14px] text-ink">{entry.label}</td>

                      {ROLES.map((role) => {
                        const value = tierFor(role, entry.permission)
                        const cellKey = `${role}:${entry.permission}`
                        const locked = role === 'Admin' && LOCKED.has(entry.permission)

                        return (
                          <td key={role} className="px-5 py-2">
                            {locked ? (
                              <span className="inline-flex items-center gap-1.5 text-[13px] text-ink-faint">
                                <Lock className="h-3 w-3" />
                                Always
                              </span>
                            ) : (
                              <Select<SubscriptionTier | ''>
                                value={value ?? ''}
                                disabled={saving === cellKey}
                                onChange={(next) =>
                                  void change(
                                    role,
                                    entry.permission,
                                    next === '' ? null : next,
                                  )
                                }
                                ariaLabel={`${entry.label} for ${role}`}
                                full
                                className={cn('w-full', saving === cellKey && 'opacity-50')}
                                options={CHOICES.map((c) => ({ value: c.value ?? '', label: c.label }))}
                              />
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
