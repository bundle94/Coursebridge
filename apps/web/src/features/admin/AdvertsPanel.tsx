import { useEffect, useState } from 'react'
import { Plus, Trash2, Upload } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Field'
import { Drawer } from '../../components/ui/Drawer'
import { Skeleton } from '../../components/ui/Skeleton'
import { Switch } from '../../components/ui/Switch'
import { ConfirmDialog, useConfirm } from '../../components/ui/ConfirmDialog'
import { advertsApi, uploadsApi, type AdvertForm } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { clock, dateTime } from '../../lib/format'
import { cn } from '../../lib/cn'
import { resolveMedia } from '../../lib/media'
import type { Advert, AdvertStatus, PromotedCourse } from '../../lib/types'

const TONE: Record<AdvertStatus, 'teal' | 'amber' | 'neutral' | 'muted'> = {
  Live: 'teal',
  Scheduled: 'amber',
  Ended: 'neutral',
  Off: 'muted',
}

/** Date input wants "YYYY-MM-DDTHH:mm" in local time; the API speaks ISO instants. */
const toLocalInput = (iso: string) => {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function AdvertsPanel() {
  const [adverts, setAdverts] = useState<Advert[] | null>(null)
  const [editing, setEditing] = useState<Advert | 'new' | null>(null)
  const { ask, dialogProps } = useConfirm()

  const load = () => {
    void advertsApi.all().then(setAdverts).catch(() => setAdverts([]))
  }

  useEffect(load, [])

  const remove = (advert: Advert) =>
    ask({
      title: `Delete "${advert.title}"?`,
      message: 'The booking and its impression count go with it. The video file stays in storage.',
      confirmLabel: 'Delete',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await advertsApi.remove(advert.id)
          setAdverts((prev) => prev?.filter((a) => a.id !== advert.id) ?? prev)
          toast.success('Advert deleted.')
        } catch (err) {
          toast.error(toApiError(err).message)
        }
      },
    })

  if (adverts === null) return <Skeleton className="h-96 w-full rounded-2xl" />

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-[16px] font-semibold text-ink">Video adverts</h3>
          <p className="mt-0.5 text-[13.5px] text-ink-muted">
            Played before and between lessons for students on the Free plan, inside their
            booking window. Course promos fill any slot no advert is booked for.
          </p>
        </div>
        <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>
          Book an advert
        </Button>
      </div>

      {adverts.length === 0 ? (
        <EmptyState
          icon={<Upload className="h-5 w-5" />}
          title="No adverts booked"
          description="Upload a video, set the dates it should run between, and it starts serving on its own."
        />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="border-b border-line bg-canvas">
                {['Advert', 'Runs', 'Status', 'Impressions', 'Clicks', ''].map((h) => (
                  <th
                    key={h}
                    className="whitespace-nowrap px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-faint"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {adverts.map((advert) => (
                <tr key={advert.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">
                    <button
                      onClick={() => setEditing(advert)}
                      className="text-left text-[14px] font-medium text-ink hover:text-teal-700 hover:underline"
                    >
                      {advert.title}
                    </button>
                    <p className="text-[12.5px] text-ink-faint">
                      {advert.advertiser}
                      {advert.durationSeconds > 0 && ` · ${clock(advert.durationSeconds)}`}
                      {advert.priority > 1 && ` · ${advert.priority}× share`}
                      {advert.notSkippable && ' · unskippable'}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-[12.5px] text-ink-muted">
                    {dateTime(advert.startsAt)}
                    <br />
                    {dateTime(advert.endsAt)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={TONE[advert.status]}>{advert.status}</Badge>
                  </td>
                  <td className="px-4 py-3 text-[14px] tabular-nums text-ink">
                    {advert.impressions.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-[14px] tabular-nums text-ink">
                    {advert.clicks.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => remove(advert)}
                      aria-label={`Delete ${advert.title}`}
                      className="rounded-lg p-1.5 text-ink-faint transition hover:bg-amber-50 hover:text-amber-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <CoursePromos />

      {editing !== null && (
        <AdvertModal
          key={editing === 'new' ? 'new' : editing.id}
          advert={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            load()
          }}
        />
      )}

      <ConfirmDialog {...dialogProps} />
    </div>
  )
}

/**
 * Which courses the platform promotes when no advert is booked, and how they perform.
 *
 * Flagging nothing is a valid state and the common one at first: the slot then falls
 * back to the recommender, so this screen is a way to override that rather than a
 * prerequisite for the feature working at all.
 */
function CoursePromos() {
  const [rows, setRows] = useState<PromotedCourse[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    void advertsApi.coursePromos().then(setRows).catch(() => setRows([]))
  }, [])

  const toggle = async (course: PromotedCourse, next: boolean) => {
    setBusy(course.id)
    try {
      await advertsApi.setPromoted(course.id, next)
      setRows((prev) => prev?.map((c) => (c.id === course.id ? { ...c, isPromoted: next } : c)) ?? prev)
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setBusy(null)
    }
  }

  const picked = rows?.filter((c) => c.isPromoted).length ?? 0

  return (
    <section className="mt-8">
      <h3 className="font-display text-[16px] font-semibold text-ink">Course promos</h3>
      <p className="mt-0.5 text-[13.5px] text-ink-muted">
        Shown in the slot whenever no advert is booked for it.{' '}
        {picked === 0
          ? 'With nothing picked, the recommender chooses a course per student.'
          : `${picked} picked — only these are shown, chosen at random between them.`}
      </p>

      {rows === null ? (
        <Skeleton className="mt-4 h-40 w-full rounded-2xl" />
      ) : (
        <div className="card mt-4 overflow-x-auto">
          <table className="w-full min-w-[620px] text-left">
            <thead>
              <tr className="border-b border-line bg-canvas">
                {['Course', 'Promoted', 'Impressions', 'Clicks', 'Rate'].map((h) => (
                  <th
                    key={h}
                    className="whitespace-nowrap px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-faint"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((course) => (
                <tr key={course.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">
                    <p className="text-[14px] font-medium text-ink">{course.title}</p>
                    <p className="text-[12.5px] text-ink-faint">
                      {course.category} · {course.creatorName}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <Switch
                      size="sm"
                      checked={course.isPromoted}
                      disabled={busy === course.id}
                      ariaLabel={`Promote ${course.title}`}
                      onChange={(next) => void toggle(course, next)}
                    />
                  </td>
                  <td className="px-4 py-3 text-[14px] tabular-nums text-ink">
                    {course.promoImpressions.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-[14px] tabular-nums text-ink">
                    {course.promoClicks.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-[13px] tabular-nums text-ink-muted">
                    {course.promoImpressions === 0
                      ? '—'
                      : `${((course.promoClicks / course.promoImpressions) * 100).toFixed(1)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function AdvertModal({
  advert,
  onClose,
  onSaved,
}: {
  advert: Advert | 'new'
  onClose: () => void
  onSaved: () => void
}) {
  const existing = advert === 'new' ? null : advert

  // Seeded once on mount. The caller gives this component a key per advert, so opening a
  // different booking remounts it rather than resetting state from an effect.
  const [form, setForm] = useState<AdvertForm>(() => {
    if (existing) {
      return {
        title: existing.title,
        advertiser: existing.advertiser,
        videoUrl: existing.videoUrl,
        durationSeconds: existing.durationSeconds,
        clickThroughUrl: existing.clickThroughUrl ?? '',
        startsAt: existing.startsAt,
        endsAt: existing.endsAt,
        isActive: existing.isActive,
        notSkippable: existing.notSkippable,
        priority: existing.priority,
      }
    }

    const inTwoWeeks = new Date()
    inTwoWeeks.setDate(inTwoWeeks.getDate() + 14)
    return {
      title: '',
      advertiser: '',
      videoUrl: '',
      durationSeconds: 0,
      clickThroughUrl: '',
      startsAt: new Date().toISOString(),
      endsAt: inTwoWeeks.toISOString(),
      isActive: true,
      notSkippable: false,
      priority: 1,
    }
  })

  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)

  const set = <K extends keyof AdvertForm>(key: K, value: AdvertForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  const upload = async (file: File) => {
    setUploading(true)
    try {
      const stored = await uploadsApi.video(file)
      set('videoUrl', stored.url)

      // Read the real runtime off the file rather than asking for it: the duration is a
      // fact about the video, and a typed number would only ever be wrong.
      const probe = document.createElement('video')
      probe.preload = 'metadata'
      probe.src = URL.createObjectURL(file)
      await new Promise<void>((resolve) => {
        probe.onloadedmetadata = () => {
          set('durationSeconds', Math.round(probe.duration))
          URL.revokeObjectURL(probe.src)
          resolve()
        }
        probe.onerror = () => resolve()
      })

      toast.success('Advert video uploaded.')
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setUploading(false)
    }
  }

  const save = async () => {
    setSaving(true)
    try {
      if (existing) await advertsApi.update(existing.id, form)
      else await advertsApi.create(form)
      toast.success(existing ? 'Advert updated.' : 'Advert booked.')
      onSaved()
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  const windowValid = new Date(form.endsAt) > new Date(form.startsAt)
  const ready = !!form.title.trim() && !!form.advertiser.trim() && !!form.videoUrl && windowValid

  return (
    // A drawer rather than a centred dialog: this form is long - two text fields, an
    // upload, a link, two dates and three switches - and a tall modal in the middle of
    // the screen fights the page behind it more than one anchored to the edge does.
    <Drawer
      open
      onClose={onClose}
      widthPercent={46}
      title={existing ? 'Edit advert' : 'Book an advert'}
      description="Shown to Free-plan students around their lessons, between the dates you set."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={saving} disabled={!ready} onClick={() => void save()}>
            {existing ? 'Save changes' : 'Book advert'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Booking name"
              hint="Internal only."
              placeholder="Coca-Cola summer"
              value={form.title}
              onChange={(e) => set('title', e.target.value)}
            />
            <Input
              label="Advertiser"
              hint="Shown to viewers beside the Ad label."
              placeholder="Coca-Cola"
              value={form.advertiser}
              onChange={(e) => set('advertiser', e.target.value)}
            />
          </div>

          <div>
            <span className="label">Advert video</span>
            {form.videoUrl ? (
              <div className="flex flex-wrap items-center gap-3">
                <video
                  src={resolveMedia(form.videoUrl)}
                  className="h-24 w-40 rounded-xl bg-stage-900 object-contain"
                  muted
                  preload="metadata"
                />
                <div className="text-[13px] text-ink-muted">
                  {form.durationSeconds > 0 ? clock(form.durationSeconds) : 'Uploaded'}
                </div>
                <label className="cursor-pointer">
                  <span className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-[13px] font-medium text-ink transition hover:bg-sunken">
                    <Upload className="h-3.5 w-3.5" />
                    Replace
                  </span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (file) void upload(file)
                    }}
                  />
                </label>
              </div>
            ) : (
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-canvas px-4 py-8 text-[13.5px] text-ink-muted transition hover:border-teal-300">
                <Upload className="h-4 w-4" />
                {uploading ? 'Uploading…' : 'Upload an MP4 or WebM'}
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) void upload(file)
                  }}
                />
              </label>
            )}
          </div>

          <Input
            label="Link"
            hint="Where “Learn more” goes. Leave empty for an advert nobody can click."
            placeholder="https://example.com/summer"
            value={form.clickThroughUrl ?? ''}
            onChange={(e) => set('clickThroughUrl', e.target.value)}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Starts"
              type="datetime-local"
              value={toLocalInput(form.startsAt)}
              onChange={(e) => set('startsAt', new Date(e.target.value).toISOString())}
            />
            <Input
              label="Ends"
              type="datetime-local"
              value={toLocalInput(form.endsAt)}
              error={windowValid ? null : 'The end must be after the start.'}
              onChange={(e) => set('endsAt', new Date(e.target.value).toISOString())}
            />
          </div>

          <Switch
            label="Available to serve"
            description="Turn off to pull the advert immediately without changing its dates."
            checked={form.isActive}
            onChange={(next) => set('isActive', next)}
          />

          <div>
            <span className="label">Share of the rotation</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {[1, 2, 3, 5, 8].map((weight) => (
                <button
                  key={weight}
                  type="button"
                  onClick={() => set('priority', weight)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-[12.5px] font-medium transition',
                    form.priority === weight
                      ? 'border-teal-600 bg-teal-600 text-white'
                      : 'border-line bg-surface text-ink-muted hover:border-teal-300',
                  )}
                >
                  {weight}×
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[13px] text-ink-faint">
              Adverts are drawn at random from everything live; this is how many entries
              this one gets. A 3× is picked three times as often as a 1×. It is a share,
              not a queue — nothing ever locks the others out.
            </p>
          </div>

          <Switch
            label="Must be watched in full"
            description="Removes the skip control, so the advert plays to the end. Use sparingly — an unskippable advert in front of every third lesson is the fastest way to make people stop watching."
            checked={form.notSkippable}
            onChange={(next) => set('notSkippable', next)}
          />

      </div>
    </Drawer>
  )
}
