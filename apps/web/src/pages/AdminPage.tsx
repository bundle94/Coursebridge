import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Banknote, BookOpen, CreditCard, Search, ShieldCheck, Users,
} from 'lucide-react'
import { PageHeader } from '../components/AppShell'
import { Avatar } from '../components/ui/Avatar'
import { Badge, TierBadge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Select } from '../components/ui/Select'
import { Skeleton } from '../components/ui/Skeleton'
import { Pagination } from '../components/ui/Pagination'
import { BarChart } from '../components/ui/BarChart'
import { StatTile } from '../components/ui/StatTile'
import { TrendChart } from '../components/ui/TrendChart'
import { InfoTooltip } from '../components/ui/InfoTooltip'
import { Switch } from '../components/ui/Switch'
import { DonutChart } from '../components/ui/DonutChart'
import { PlansTab } from '../features/admin/PlansTab'
import { PermissionsPanel } from '../features/admin/PermissionsPanel'
import { SettingsPanel } from '../features/admin/SettingsPanel'
import { CategoriesPanel } from '../features/admin/CategoriesPanel'
import { ChangeLogPanel } from '../features/admin/ChangeLogPanel'
import { AdvertsPanel } from '../features/admin/AdvertsPanel'
import { DiscountCodesPanel } from '../features/admin/DiscountCodesPanel'
import { LiveClassesPanel } from '../features/admin/LiveClassesPanel'
import { ReviewsPanel } from '../features/admin/ReviewsPanel'
import { UserDetailModal } from '../features/admin/UserDetailModal'
import { adminApi } from '../api/endpoints'
import { toApiError } from '../api/client'
import { toast } from '../store/toast'
import { money, relativeTime } from '../lib/format'
import { cn } from '../lib/cn'
import type {
  AdminUser, CourseListItem, PlatformStats, SignupRange, SignupSeries, SubscriptionTier, UserRole,
} from '../lib/types'

type Tab = 'overview' | 'users' | 'courses' | 'live' | 'reviews' | 'plans' | 'adverts' | 'discounts' | 'config'

const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'users', label: 'Users' },
  { key: 'courses', label: 'Courses' },
  { key: 'live', label: 'Live classes' },
  { key: 'reviews', label: 'Reviews' },
  { key: 'plans', label: 'Plans' },
  { key: 'adverts', label: 'Adverts' },
  { key: 'discounts', label: 'Discounts' },
  { key: 'config', label: 'Configuration' },
]

const TAB_KEYS: Tab[] = TABS.map((t) => t.key)

export function AdminPage() {
  // In the URL so a tab can be linked to directly. Moderation, reports and payouts are
  // not among these any more - they are worklists people sit in, and each has its own
  // route and navigation entry.
  const [params, setParams] = useSearchParams()
  const requested = params.get('tab')
  const tab: Tab = TAB_KEYS.includes(requested as Tab) ? (requested as Tab) : 'overview'
  const setTab = (next: Tab) =>
    setParams(next === 'overview' ? {} : { tab: next }, { replace: true })

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Platform"
        title="Administration"
        description="Accounts, plans and the course catalogue."
      />

      {/* Scrolls rather than wraps, so ten tabs stay on one line in a narrow window. */}
      <div className="mb-3 -mx-1 flex gap-1 overflow-x-auto border-b border-line px-1">
        {TABS.map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            aria-current={tab === item.key ? 'page' : undefined}
            className={cn(
              'shrink-0 border-b-2 px-4 py-2.5 text-[14px] font-medium transition',
              tab === item.key
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-ink-muted hover:border-line hover:text-ink',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && <OverviewTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'courses' && <CoursesTab />}
      {tab === 'live' && <LiveClassesPanel />}
      {tab === 'reviews' && <ReviewsPanel />}
      {tab === 'plans' && <PlansTab />}
      {tab === 'adverts' && <AdvertsPanel />}
      {tab === 'discounts' && <DiscountCodesPanel />}
      {tab === 'config' && <ConfigTab />}
    </div>
  )
}

function OverviewTab() {
  const [stats, setStats] = useState<PlatformStats | null>(null)
  // One range drives both charts, and one request feeds them.
  const [range, setRange] = useState<SignupRange>('week')
  const [series, setSeries] = useState<SignupSeries | null>(null)

  useEffect(() => {
    void adminApi.stats().then(setStats).catch(() => undefined)
  }, [])

  useEffect(() => {
    setSeries(null)
    void adminApi.signups(range).then(setSeries).catch(() => setSeries(null))
  }, [range])

  if (!stats) {
    return (
      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-2xl" />
        ))}
      </div>
    )
  }

  const subscribers = stats.activeProSubs + stats.activeUltimateSubs
  const monthly = stats.proMonthlyRevenue + stats.ultimateMonthlyRevenue

  /*
   * Four tiles, one row. The headline number is the total and the breakdown sits in the
   * hint: eight tiles meant the reader had to add Students and Creators together
   * themselves to get the number the first tile already showed.
   */
  const tiles = [
    {
      icon: <Users className="h-7 w-7" />,
      tone: 'teal' as const,
      label: 'Users',
      value: stats.totalUsers.toString(),
      hint: `${stats.students} students · ${stats.creators} creators`,
    },
    {
      icon: <BookOpen className="h-7 w-7" />,
      tone: 'sky' as const,
      label: 'Published courses',
      value: stats.publishedCourses.toString(),
      hint: 'in the catalogue',
    },
    {
      icon: <CreditCard className="h-7 w-7" />,
      tone: 'violet' as const,
      label: 'Subscriptions',
      value: subscribers.toString(),
      hint: `${stats.activeProSubs} Pro · ${stats.activeUltimateSubs} Ultimate · ${money(monthly, stats.currency)}/mo`,
    },
    {
      icon: <Banknote className="h-7 w-7" />,
      tone: 'amber' as const,
      label: 'Course revenue',
      // Named precisely: this is what enrolments brought in, not the catalogue's list
      // value, and it excludes subscription income entirely.
      value: money(stats.grossRevenue, stats.currency),
      // "Course revenue" already says this is not subscription income, so the hint
      // spends its width on the enrolment count instead - the longer wording clipped.
      hint: `from ${stats.enrollments} paid enrolments`,
    },
  ]

  return (
    <>
      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile) => (
          <StatTile
            key={tile.label}
            icon={tile.icon}
            tone={tile.tone}
            label={tile.label}
            value={tile.value}
            hint={tile.hint}
          />
        ))}
      </div>

      {/* Shared control for both charts, sitting above the row they drive. */}
      <div className="mt-6 flex items-center justify-between gap-3">
        <h2 className="font-display text-[15px] font-semibold text-ink">Activity</h2>
        <RangeTabs value={range} onChange={setRange} label="Chart time range" />
      </div>

      {/* Not equal halves: the activity chart carries seven buckets of paired bars and
          wants the width, while the roles ring needs only enough for a 140px circle and
          its legend. */}
      <div className="mt-3 grid gap-2 lg:grid-cols-[2.1fr_1fr]">
        <ActivityCard series={series} range={range} />
        <RolesCard series={series} />
      </div>
    </>
  )
}

const PAGE_SIZE = 20

const RANGES: { key: SignupRange; label: string }[] = [
  { key: 'week', label: '7 days' },
  { key: 'month', label: 'Monthly' },
  { key: 'year', label: 'Yearly' },
]

function RangeTabs({
  value,
  onChange,
  label,
}: {
  value: SignupRange
  onChange: (next: SignupRange) => void
  label: string
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center gap-1 rounded-xl border border-line bg-canvas p-1"
    >
      {RANGES.map((range) => (
        <button
          key={range.key}
          onClick={() => onChange(range.key)}
          aria-pressed={value === range.key}
          className={cn(
            'rounded-lg px-2.5 py-1 text-[12.5px] font-medium transition',
            value === range.key ? 'bg-teal-600 text-white shadow-sm' : 'text-ink-muted hover:bg-sunken',
          )}
        >
          {range.label}
        </button>
      ))}
    </div>
  )
}

/** Longer tooltip text than the abbreviated axis label can carry. */
function describe(range: SignupRange, iso: string) {
  const date = new Date(iso)
  if (range === 'year') return date.getUTCFullYear().toString()
  if (range === 'month')
    return date.toLocaleDateString('en-IE', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  return date.toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })
}

/** Validated pair - two greens cannot satisfy both contrast and separation. */
const SERIES_COLOURS = { users: '#0D8F80', enrolments: '#B8761F' } as const

/**
 * Left half of the charts row. The time range comes from the shared control above; the
 * checkboxes pick which measures are plotted. Each carries its series colour, so they
 * double as the chart's legend - identity is never left to colour alone.
 */
function ActivityCard({ series, range }: { series: SignupSeries | null; range: SignupRange }) {
  // Both on by default: the interesting read is the two lines against each other -
  // registrations that do not turn into enrolments is the thing worth noticing.
  const [showUsers, setShowUsers] = useState(true)
  const [showEnrolments, setShowEnrolments] = useState(true)
  // The line is the default: over a seven-day or twelve-month range the direction of
  // travel is the thing being asked about, and it matches the learning-time chart on the
  // student overview. Bars are a step away for anyone comparing single periods.
  const [bars, setBars] = useState(false)

  const plotted = [
    showUsers && {
      key: 'users',
      label: 'Users',
      color: SERIES_COLOURS.users,
      values: series?.points.map((p) => p.users) ?? [],
    },
    showEnrolments && {
      key: 'enrolments',
      label: 'Enrolments',
      color: SERIES_COLOURS.enrolments,
      values: series?.points.map((p) => p.enrollments) ?? [],
    },
  ].filter(Boolean) as { key: string; label: string; color: string; values: number[] }[]

  const title =
    showUsers && showEnrolments
      ? 'Registrations and enrolments'
      : showEnrolments
        ? 'Course enrolments'
        : 'Registered users'

  const subtitle = !series
    ? 'Loading…'
    : [
        showUsers && `${series.totalUsers.toLocaleString()} users`,
        showEnrolments && `${series.totalEnrollments.toLocaleString()} enrolments`,
      ]
        .filter(Boolean)
        .join(' · ') || 'Nothing selected'

  return (
    <section className="card p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5">
            <h3 className="font-display text-[15px] font-semibold text-ink">{title}</h3>
            <InfoTooltip title="Bars or a line?" placement="bottom" align="left">
              Bars compare one period against another — they are easiest to read when you
              want to know which day or month was busiest. The line is the same figures
              joined up, which makes the direction of travel clearer over a long range and
              matches the learning-time chart on the student overview. Switching changes
              only how the numbers are drawn, never which numbers they are.
            </InfoTooltip>
          </div>
          <p className="mt-0.5 text-[12.5px] text-ink-faint">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <Switch
            size="sm"
            label="Switch to bar chart"
            checked={bars}
            onChange={setBars}
          />

          <SeriesToggle
            label="Users"
            color={SERIES_COLOURS.users}
            checked={showUsers}
            // Never let both be unchecked - an axis with no bars is not a state worth having.
            onChange={(next) => (next || showEnrolments) && setShowUsers(next)}
          />
          <SeriesToggle
            label="Enrolments"
            color={SERIES_COLOURS.enrolments}
            checked={showEnrolments}
            onChange={(next) => (next || showUsers) && setShowEnrolments(next)}
          />
        </div>
      </div>

      {series === null ? (
        <Skeleton className="h-[312px] w-full" />
      ) : (
        /* Both charts take the same labels and series, so switching is a swap of the
           drawing and nothing else - no refetch, no reshaping of the data. */
        bars ? (
          <BarChart
            labels={series.points.map((p) => p.label)}
            titles={series.points.map((p) => describe(range, p.start))}
            series={plotted}
            // Same plot height as the overview's learning-time chart, so the two read as
            // the same kind of object rather than two charts at two scales.
            height={280}
            emptyMessage="Nothing selected."
          />
        ) : (
          <TrendChart
            labels={series.points.map((p) => p.label)}
            series={plotted}
            height={280}
            emptyMessage="Nothing selected."
          />
        )
      )}
    </section>
  )
}

/** A checkbox that also serves as the legend swatch for its series. */
function SeriesToggle({
  label,
  color,
  checked,
  onChange,
}: {
  label: string
  color: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return (
    // The legend is the control. A swatch with a label beside a chart already reads as
    // "this series"; making it clickable means one thing to look at instead of two.
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        'flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition select-none',
        checked ? 'border-line bg-surface' : 'border-transparent',
      )}
    >
      <span
        aria-hidden
        className={cn('h-2.5 w-2.5 rounded-full transition', !checked && 'opacity-30')}
        style={{ backgroundColor: color }}
      />
      <span
        className={cn(
          'text-[12.5px] font-medium transition-colors',
          checked ? 'text-ink' : 'text-ink-faint line-through decoration-ink-faint/50',
        )}
      >
        {label}
      </span>
    </button>
  )
}

/**
 * Role split of the accounts registered inside the shared time range. Three categories,
 * so a donut reads it at a glance; the hues are validated for colour-blind separation
 * (see docs/architecture.md) and every slice is named in the legend.
 */
function RolesCard({ series }: { series: SignupSeries | null }) {
  const slices = [
    { label: 'Students', value: series?.students ?? 0, color: '#0D8F80' },
    { label: 'Creators', value: series?.creators ?? 0, color: '#B8761F' },
    { label: 'Admins', value: series?.admins ?? 0, color: '#7C5CBF' },
  ]

  return (
    <section className="card p-5">
      <div className="mb-4">
        <h3 className="font-display text-[15px] font-semibold text-ink">Users by role</h3>
        <p className="mt-0.5 text-[12.5px] text-ink-faint">
          {series
            ? `${series.totalUsers.toLocaleString()} registered in this period`
            : 'Loading…'}
        </p>
      </div>

      <div className="flex min-h-[312px] items-center">
        {series === null ? (
          <Skeleton className="h-[312px] w-full" />
        ) : (
          <DonutChart
            slices={slices}
            // Bigger than the overview's 140px ring, and stacked: this card is now two
            // and a half times the height of the rail that one sits in, and a 140px
            // circle with the legend beside it left the card looking mostly empty.
            size={200}
            thickness={26}
            centreLabel="registered"
            className="w-full"
            stacked
          />
        )}
      </div>
    </section>
  )
}


type ConfigSection = 'permissions' | 'settings' | 'categories' | 'log'

/** Everything tunable about the platform, grouped so the page is not one long wall. */
function ConfigTab() {
  const [section, setSection] = useState<ConfigSection>('permissions')

  const sections: { key: ConfigSection; label: string; blurb: string }[] = [
    { key: 'permissions', label: 'Plans & permissions', blurb: 'Which plan unlocks what, per role.' },
    { key: 'settings', label: 'Operational settings', blurb: 'Thresholds, limits and commission.' },
    { key: 'categories', label: 'Course categories', blurb: 'What creators can file a course under.' },
    { key: 'log', label: 'Change log', blurb: 'Every configuration change, who made it and when.' },
  ]

  const active = sections.find((s) => s.key === section)!

  return (
    <>
      <div className="mb-5 flex flex-wrap gap-2">
        {sections.map((s) => (
          <button
            key={s.key}
            onClick={() => setSection(s.key)}
            aria-pressed={section === s.key}
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition',
              section === s.key
                ? 'border-teal-600 bg-teal-600 text-white'
                : 'border-line bg-surface text-ink-muted hover:border-teal-300 hover:text-teal-700',
            )}
          >
            {s.label}
          </button>
        ))}
      </div>

      <p className="mb-4 text-[13px] text-ink-faint">{active.blurb}</p>

      {section === 'permissions' && <PermissionsPanel />}
      {section === 'settings' && <SettingsPanel />}
      {section === 'categories' && <CategoriesPanel />}
      {section === 'log' && <ChangeLogPanel />}
    </>
  )
}

function UsersTab() {
  // Opened by clicking a name. Read-only; the row keeps the actions.
  const [detailFor, setDetailFor] = useState<string | null>(null)

  const [users, setUsers] = useState<AdminUser[] | null>(null)
  const [query, setQuery] = useState('')
  const [role, setRole] = useState<UserRole | ''>('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = () => {
    setUsers(null)
    void adminApi
      .users({ q: query || undefined, role: role || undefined, page, pageSize: PAGE_SIZE })
      .then((result) => {
        setUsers(result.items)
        setTotal(result.total)
      })
      .catch(() => setUsers([]))
  }

  // Narrowing the search invalidates the current page number.
  useEffect(() => {
    setPage(1)
  }, [query, role])

  useEffect(() => {
    const timer = setTimeout(load, 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, role, page])

  const setTier = async (id: string, tier: SubscriptionTier) => {
    setBusyId(id)
    try {
      await adminApi.setTier(id, tier)
      toast.success(`Plan changed to ${tier}.`)
      load()
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setBusyId(null)
    }
  }

  const setActive = async (id: string, active: boolean) => {
    setBusyId(id)
    try {
      await adminApi.setActive(id, active)
      toast.success(active ? 'Account enabled.' : 'Account disabled.')
      load()
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <div className="mb-4 flex items-start gap-4 rounded-2xl border border-teal-200 bg-teal-50/60 p-5">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
        <p className="text-[14px] leading-relaxed text-teal-900">
          Permissions come from the role-and-tier matrix seeded in the database. Changing a user's
          plan here changes what their interface offers them the next time their token refreshes.
        </p>
      </div>

      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or email"
            aria-label="Search users"
            className="field pl-10"
          />
        </div>

        <Select<UserRole | ''>
          value={role}
          onChange={setRole}
          ariaLabel="Filter by role"
          align="left"
          sizing="field"
          className="w-[160px]"
          options={[
            { value: '', label: 'All roles' },
            { value: 'Student', label: 'Students' },
            { value: 'Creator', label: 'Creators' },
            { value: 'Admin', label: 'Admins' },
          ]}
        />
      </div>

      <div className="card overflow-hidden">
        {users === null ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : users.length === 0 ? (
          <p className="px-5 py-10 text-center text-[13.5px] text-ink-muted">No users matched.</p>
        ) : (
          <ul>
            {users.map((user) => (
              <li
                key={user.id}
                className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-3.5 last:border-0"
              >
                <Avatar name={user.fullName} src={user.avatarUrl} size="md" />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDetailFor(user.id)}
                      className="truncate text-left text-[14px] font-medium text-ink underline-offset-2 hover:text-teal-700 hover:underline"
                    >
                      {user.fullName}
                    </button>
                    <Badge tone="neutral">{user.role}</Badge>
                    {!user.isActive && <Badge tone="amber">Disabled</Badge>}
                  </div>
                  <p className="truncate text-[12.5px] text-ink-faint">
                    {user.email} · joined {relativeTime(user.createdAt)}
                  </p>
                </div>

                <TierBadge tier={user.tier} />

                <Select<SubscriptionTier>
                  value={user.tier}
                  disabled={busyId === user.id}
                  onChange={(tier) => void setTier(user.id, tier)}
                  ariaLabel={`Plan for ${user.fullName}`}
                  className="w-[118px]"
                  options={[
                    { value: 'Free', label: 'Free' },
                    { value: 'Pro', label: 'Pro' },
                    { value: 'Ultimate', label: 'Ultimate' },
                  ]}
                />

                <Button
                  variant={user.isActive ? 'danger' : 'secondary'}
                  size="sm"
                  loading={busyId === user.id}
                  onClick={() => void setActive(user.id, !user.isActive)}
                >
                  {user.isActive ? 'Disable' : 'Enable'}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Pagination
        className="mt-5"
        page={page}
        pageCount={Math.max(1, Math.ceil(total / PAGE_SIZE))}
        total={total}
        pageSize={PAGE_SIZE}
        itemLabel="users"
        onChange={setPage}
      />

      <UserDetailModal userId={detailFor} onClose={() => setDetailFor(null)} />
    </>
  )
}

type PublishedFilter = 'all' | 'published' | 'draft'

function CoursesTab() {
  const [courses, setCourses] = useState<CourseListItem[] | null>(null)
  const [query, setQuery] = useState('')
  const [published, setPublished] = useState<PublishedFilter>('all')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = () => {
    setCourses(null)
    void adminApi
      .courses({
        q: query || undefined,
        published: published === 'all' ? undefined : published === 'published',
        page,
        pageSize: PAGE_SIZE,
      })
      .then((result) => {
        setCourses(result.items)
        setTotal(result.total)
      })
      .catch(() => setCourses([]))
  }

  // Narrowing the results invalidates the current page number.
  useEffect(() => {
    setPage(1)
  }, [query, published])

  useEffect(() => {
    const timer = setTimeout(load, 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, published, page])

  const togglePublished = async (id: string, published: boolean) => {
    setBusyId(id)
    try {
      await adminApi.setPublished(id, published)
      toast.success(published ? 'Course published.' : 'Course unpublished.')
      load()
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, category or creator"
            aria-label="Search courses"
            className="field pl-10"
          />
        </div>

        <div
          role="group"
          aria-label="Filter by publication state"
          className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1"
        >
          {([
            { key: 'all' as const, label: 'All' },
            { key: 'published' as const, label: 'Published' },
            { key: 'draft' as const, label: 'Drafts' },
          ]).map((option) => (
            <button
              key={option.key}
              onClick={() => setPublished(option.key)}
              aria-pressed={published === option.key}
              className={cn(
                'rounded-lg px-3 py-1.5 text-[13px] font-medium transition',
                published === option.key
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-ink-muted hover:bg-sunken',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {courses === null ? (
        <div className="card space-y-3 p-5">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : courses.length === 0 ? (
        <p className="card px-5 py-10 text-center text-[13.5px] text-ink-muted">
          No courses matched.
        </p>
      ) : (
      <div className="card overflow-hidden">
        <ul>
          {courses.map((course) => (
            <li
              key={course.id}
              className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-3.5 last:border-0"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Straight to the course as a student sees it. An admin counts as
                      the owner for visibility, so a draft opens here too. */}
                  <Link
                    to={`/app/courses/${course.slug}`}
                    className="truncate text-[14px] font-medium text-ink underline-offset-2
                               transition hover:text-teal-700 hover:underline"
                  >
                    {course.title}
                  </Link>
                  {course.isPublished ? (
                    <Badge tone="success">Published</Badge>
                  ) : (
                    <Badge tone="amber">Draft</Badge>
                  )}
                  <Badge tone="neutral">{course.category}</Badge>
                </div>
                <p className="truncate text-[12.5px] text-ink-faint">
                  {course.creator.fullName} · {course.lessonCount} lessons · {course.enrollmentCount}{' '}
                  enrolled ·{' '}
                  {course.isFree ? 'Free' : money(course.price, course.currency)}
                </p>
              </div>

              {/* Publishing is the admin's lever here, not authoring. Changing a creator's
                  words is their job, not ours; this page decides what reaches students. */}
              <Button
                variant="secondary"
                size="sm"
                loading={busyId === course.id}
                onClick={() => void togglePublished(course.id, !course.isPublished)}
              >
                {course.isPublished ? 'Unpublish' : 'Publish'}
              </Button>
              </li>
          ))}
        </ul>
      </div>
      )}

      <Pagination
        className="mt-5"
        page={page}
        pageCount={Math.max(1, Math.ceil(total / PAGE_SIZE))}
        total={total}
        pageSize={PAGE_SIZE}
        itemLabel="courses"
        onChange={setPage}
      />
    </>
  )
}
