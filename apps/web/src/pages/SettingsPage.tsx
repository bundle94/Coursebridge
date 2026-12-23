import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { PageHeader } from '../components/AppShell'
import { Button } from '../components/ui/Button'
import { Input, Textarea } from '../components/ui/Field'
import { Avatar } from '../components/ui/Avatar'
import { TierBadge } from '../components/ui/Badge'
import { authApi, uploadsApi } from '../api/endpoints'
import { toApiError } from '../api/client'
import { toast } from '../store/toast'
import { useAuth } from '../store/auth'
import { NotificationSettings } from '../features/settings/NotificationSettings'
import { DeactivateAccount } from '../features/settings/DeactivateAccount'
import { ChangePassword } from '../features/settings/ChangePassword'
import { ChangeEmail } from '../features/settings/ChangeEmail'
import { InfoTooltip } from '../components/ui/InfoTooltip'
import { PreferencesPanel } from '../features/settings/PreferencesPanel'
import { ProfileDetailsCard } from '../features/settings/ProfileDetailsCard'
import { cn } from '../lib/cn'
import type { UserProfile } from '../lib/types'

const TABS = [
  { id: 'profile', label: 'Profile' },
  { id: 'security', label: 'Security' },
  { id: 'preferences', label: 'Preferences' },
] as const

type TabId = (typeof TABS)[number]['id']

export function SettingsPage() {
  const { user, refreshProfile } = useAuth()
  const [params, setParams] = useSearchParams()

  const requested = params.get('tab')
  const tab: TabId = TABS.some((t) => t.id === requested) ? (requested as TabId) : 'profile'

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Settings" description="Your profile, your account, and how CourseBridge behaves for you." />

      <div role="tablist" aria-label="Settings sections" className="mb-6 flex gap-1 border-b border-line">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            role="tab"
            aria-selected={tab === entry.id}
            onClick={() => setParams(entry.id === 'profile' ? {} : { tab: entry.id }, { replace: true })}
            className={cn(
              'border-b-2 px-4 py-2.5 text-[14px] font-medium transition',
              tab === entry.id
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-ink-muted hover:border-line hover:text-ink',
            )}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {tab === 'profile' && <ProfileTab user={user} refreshProfile={refreshProfile} />}

      {tab === 'security' && (
        <div className="space-y-6 pb-6">
          <ChangeEmail />
          <ChangePassword />

          {/* Its own action, not part of saving anything. */}
          <div className="pt-4">
            <DeactivateAccount />
          </div>
        </div>
      )}

      {tab === 'preferences' && (
        <div className="space-y-6">
          <ProfileDetailsCard />
          <NotificationSettings />
          <PreferencesPanel />
        </div>
      )}
    </div>
  )
}


function ProfileTab({
  user,
  refreshProfile,
}: {
  user: UserProfile | null
  refreshProfile: () => Promise<void>
}) {
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [headline, setHeadline] = useState('')
  const [bio, setBio] = useState('')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!user) return
    setFirstName(user.firstName)
    setLastName(user.lastName)
    setPhoneNumber(user.phoneNumber ?? '')
    setHeadline(user.headline ?? '')
    setAvatarUrl(user.avatarUrl ?? null)
  }, [user])

  if (!user) return null

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      await authApi.updateProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phoneNumber: phoneNumber.trim(),
        headline: headline.trim(),
        bio: bio.trim(),
        avatarUrl,
      })
      await refreshProfile()
      toast.success('Profile updated.')
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  const uploadAvatar = async (file: File) => {
    try {
      const stored = await uploadsApi.image(file)
      setAvatarUrl(stored.url)
      toast.success('Photo uploaded. Save to apply it.')
    } catch (err) {
      toast.error(toApiError(err).message)
    }
  }

  return (
    <form onSubmit={save} className="space-y-6 pb-6">
      <section className="card p-6">
        <h2 className="mb-5 font-display text-[16px] font-semibold text-ink">Photo</h2>
        <div className="flex items-center gap-5">
          <Avatar name={user.fullName} src={avatarUrl} size="xl" />
          <div>
            <label className="cursor-pointer">
              <span className="inline-flex h-9 items-center rounded-lg border border-line bg-surface px-3.5 text-[13px] font-medium text-ink transition hover:bg-sunken">
                Upload a photo
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void uploadAvatar(file)
                }}
              />
            </label>
            <p className="mt-2 text-[12.5px] text-ink-faint">PNG, JPEG or WebP, up to 8 MB.</p>
          </div>
        </div>
      </section>

      <section className="card p-6">
        <h2 className="mb-5 font-display text-[16px] font-semibold text-ink">Details</h2>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="First name" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
            <Input label="Last name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
          </div>

          <Input
            label="Phone number"
            type="tel"
            labelAccessory={
              <InfoTooltip title="Include the country code">
                Start with the country code of the country the number belongs to, like
                +353 for Ireland or +44 for the UK. Without it we cannot tell which
                country a number is from, and calls or texts may not reach you.
              </InfoTooltip>
            }
            placeholder="+353 85 123 4567"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
          />

          <Input
            label="Headline"
            maxLength={160}
            placeholder={user.role === 'Creator' ? 'Design systems lead, 11 years in product' : 'What are you learning?'}
            hint="Shown next to your name on course pages."
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
          />

          <Textarea
            label="About you"
            rows={5}
            maxLength={2000}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
          />
        </div>
      </section>

      <section className="card flex flex-wrap items-center gap-4 p-6">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[16px] font-semibold text-ink">Plan</h2>
          <div className="mt-1.5 flex items-center gap-2">
            <TierBadge tier={user.tier} />
            <span className="text-[13.5px] text-ink-muted">
              {user.permissions.length} permissions active
            </span>
          </div>
        </div>
        <Link to="/billing">
          <Button variant="secondary">Manage plan</Button>
        </Link>
      </section>

      <div className="flex justify-end">
        <Button type="submit" loading={saving}>Save changes</Button>
      </div>
    </form>
  )
}
