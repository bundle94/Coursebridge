import { useEffect, useState } from 'react'
import { Plus, Tag, Trash2 } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Field'
import { Select } from '../../components/ui/Select'
import { Drawer } from '../../components/ui/Drawer'
import { Skeleton } from '../../components/ui/Skeleton'
import { Switch } from '../../components/ui/Switch'
import { ConfirmDialog, useConfirm } from '../../components/ui/ConfirmDialog'
import { coursesApi, discountCodesApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { dateTime } from '../../lib/format'
import type { CourseListItem, DiscountCode, DiscountKind } from '../../lib/types'

/** Date inputs want "YYYY-MM-DDTHH:mm" in local time; the API speaks ISO instants. */
const toLocalInput = (iso?: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const toIso = (local: string) => (local ? new Date(local).toISOString() : null)

/**
 * Discount codes, for whoever runs the platform.
 *
 * Kept out of the creators' hands on purpose: a code spends the platform's commission as
 * well as the creator's revenue, and one mistyped percentage on a busy course is an
 * expensive afternoon.
 */
export function DiscountCodesPanel() {
  const [codes, setCodes] = useState<DiscountCode[] | null>(null)
  const [courses, setCourses] = useState<CourseListItem[]>([])
  const [editing, setEditing] = useState<DiscountCode | 'new' | null>(null)
  const { ask, dialogProps } = useConfirm()

  const load = async () => {
    try {
      setCodes(await discountCodesApi.list())
    } catch {
      setCodes([])
    }
  }

  useEffect(() => {
    void load()
    // Only published, paid courses can carry a code worth anything.
    void coursesApi
      .browse({ page: 1, pageSize: 48 })
      .then((r) => setCourses(r.items.filter((c) => !c.isFree)))
      .catch(() => setCourses([]))
  }, [])

  const remove = (code: DiscountCode) =>
    ask({
      title: `Delete ${code.code}?`,
      message:
        'Nobody will be able to use it again. Enrolments that already used it keep their '
        + 'price and the code they paid with.',
      confirmLabel: 'Delete code',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await discountCodesApi.remove(code.id)
          await load()
          toast.success('Code deleted.')
        } catch (err) {
          toast.error(toApiError(err).message)
        }
      },
    })

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-[16px] font-semibold text-ink">Discount codes</h2>
          <p className="mt-0.5 text-[13.5px] text-ink-muted">
            Codes students can enter when they enrol. One per course, or across the catalogue.
          </p>
        </div>
        <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>
          New code
        </Button>
      </div>

      {codes === null ? (
        <div className="space-y-2">
          <Skeleton className="h-16 w-full rounded-2xl" />
          <Skeleton className="h-16 w-full rounded-2xl" />
        </div>
      ) : codes.length === 0 ? (
        <EmptyState
          icon={<Tag className="h-5 w-5" />}
          title="No discount codes"
          description="Create one and students can enter it on the order summary when they enrol."
          action={<Button onClick={() => setEditing('new')}>New code</Button>}
        />
      ) : (
        <ul className="space-y-2">
          {codes.map((code) => (
            <li
              key={code.id}
              className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3"
            >
              <span className="rounded-lg bg-sunken px-2.5 py-1 font-mono text-[13px] font-semibold tracking-wide text-ink">
                {code.code}
              </span>

              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium text-ink">{code.label}</p>
                <p className="text-[12.5px] text-ink-faint">
                  {code.kind === 'Percentage' ? `${code.value}% off` : `${code.value} off`}
                  {' · '}
                  {code.courseTitle ?? 'Every course'}
                  {code.endsAt && ` · until ${dateTime(code.endsAt)}`}
                </p>
              </div>

              <span className="text-[12.5px] tabular-nums text-ink-faint">
                {code.redemptions}
                {code.maxRedemptions > 0 ? ` / ${code.maxRedemptions}` : ''} used
              </span>

              <Badge tone={code.isLive ? 'teal' : 'neutral'}>{code.isLive ? 'Live' : 'Off'}</Badge>

              <button
                type="button"
                onClick={() => setEditing(code)}
                className="rounded-lg px-2.5 py-1 text-[13px] font-medium text-ink-muted transition hover:bg-sunken hover:text-ink"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => remove(code)}
                aria-label={`Delete ${code.code}`}
                className="rounded-lg p-1.5 text-ink-faint transition hover:bg-amber-50 hover:text-amber-700"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <CodeDrawer
          code={editing === 'new' ? null : editing}
          courses={courses}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null)
            await load()
          }}
        />
      )}

      <ConfirmDialog {...dialogProps} />
    </>
  )
}

function CodeDrawer({
  code,
  courses,
  onClose,
  onSaved,
}: {
  code: DiscountCode | null
  courses: CourseListItem[]
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [text, setText] = useState(code?.code ?? '')
  const [label, setLabel] = useState(code?.label ?? '')
  const [kind, setKind] = useState<DiscountKind>(code?.kind ?? 'Percentage')
  const [value, setValue] = useState(code?.value ?? 10)
  const [courseId, setCourseId] = useState(code?.courseId ?? '')
  const [startsAt, setStartsAt] = useState(toLocalInput(code?.startsAt))
  const [endsAt, setEndsAt] = useState(toLocalInput(code?.endsAt))
  const [maxRedemptions, setMaxRedemptions] = useState(code?.maxRedemptions ?? 0)
  const [isActive, setIsActive] = useState(code?.isActive ?? true)
  const [saving, setSaving] = useState(false)

  const ready = text.trim().length > 0 && label.trim().length > 0 && value > 0

  const save = async () => {
    setSaving(true)
    try {
      const body = {
        code: text.trim().toUpperCase(),
        label: label.trim(),
        kind,
        value,
        courseId: courseId || null,
        startsAt: toIso(startsAt),
        endsAt: toIso(endsAt),
        maxRedemptions,
        isActive,
      }
      if (code) await discountCodesApi.update(code.id, body)
      else await discountCodesApi.create(body)
      await onSaved()
      toast.success(code ? 'Code updated.' : 'Code created.')
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      widthPercent={42}
      title={code ? `Edit ${code.code}` : 'New discount code'}
      description="What it is worth, what it applies to, and how long it lasts."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={saving} disabled={!ready} onClick={() => void save()}>
            {code ? 'Save changes' : 'Create code'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Input
          label="Code"
          placeholder="LAUNCH20"
          hint="What the student types. Case does not matter."
          value={text}
          onChange={(e) => setText(e.target.value.toUpperCase())}
          className="font-mono uppercase"
        />

        <Input
          label="Name"
          placeholder="Launch offer"
          hint="Shown to the student when the code is accepted."
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <span className="label">Kind</span>
            <Select<DiscountKind>
              value={kind}
              onChange={setKind}
              ariaLabel="Discount kind"
              sizing="field"
              align="left"
              options={[
                { value: 'Percentage', label: 'Percentage off' },
                { value: 'FixedAmount', label: 'Fixed amount off' },
              ]}
            />
          </div>
          <Input
            label={kind === 'Percentage' ? 'Percent off' : 'Amount off'}
            type="number"
            min={1}
            max={kind === 'Percentage' ? 100 : undefined}
            value={value || ''}
            onChange={(e) => setValue(Number(e.target.value))}
          />
        </div>

        <div>
          <span className="label">Applies to</span>
          <Select<string>
            value={courseId}
            onChange={setCourseId}
            ariaLabel="Course"
            sizing="field"
            align="left"
            options={[
              { value: '', label: 'Every paid course' },
              ...courses.map((c) => ({ value: c.id, label: c.title })),
            ]}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Starts"
            type="datetime-local"
            hint="Leave empty to start now."
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
          />
          <Input
            label="Ends"
            type="datetime-local"
            hint="Leave empty for no end."
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
          />
        </div>

        <Input
          label="Redemption limit"
          type="number"
          min={0}
          hint="Zero means unlimited."
          value={maxRedemptions}
          onChange={(e) => setMaxRedemptions(Number(e.target.value))}
        />

        <Switch
          label="Active"
          description="Switch off to retire the code without deleting what it has already done."
          checked={isActive}
          onChange={setIsActive}
        />
      </div>
    </Drawer>
  )
}
