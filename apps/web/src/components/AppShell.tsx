import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Banknote, BarChart3, BookOpen, ClipboardCheck, Compass, CreditCard, Flag, GraduationCap,
  LayoutGrid, LogOut, Menu, MessagesSquare, PanelLeftClose, PanelLeftOpen, Settings, Video,
} from 'lucide-react'
import { useAuth } from '../store/auth'
import { usePreferences } from '../store/preferences'
import { ProfileDetailsModal } from '../features/profile/ProfileDetailsModal'
import { LearningDrawer } from '../features/learn/LearningDrawer'
import { NotificationBell } from '../features/notifications/NotificationBell'
import { LearningFab } from './LearningFab'
import { accountApi, chatApi } from '../api/endpoints'
import { useAdminBadges } from '../store/adminBadges'
import { useHubEvent } from '../hooks/useHubConnection'
import { playMessageTone } from '../lib/notificationSound'
import { useRealtime } from '../realtime/RealtimeProvider'
import { Avatar } from './ui/Avatar'
import { TierBadge } from './ui/Badge'
import { Logo } from './Logo'
import { cn } from '../lib/cn'
import type { Permission } from '../lib/types'

interface NavItem {
  to: string
  label: string
  icon: React.ReactNode
  /** Hidden unless the user holds this permission. */
  permission?: Permission
  roles?: ('Student' | 'Creator' | 'Admin')[]
  /**
   * Which pending count to show beside the label, if any.
   *
   * Only for places where work actually queues up and then clears. A badge that never
   * reaches zero is noise, and teaches people to stop reading the ones that matter.
   */
  badge?: 'messages' | 'review' | 'reports' | 'payouts'
}

const iconClass = 'h-[18px] w-[18px]'

/**
 * A section's heading can differ by role. "Learn" is right for the people learning, and
 * wrong for an administrator whose Overview is the admin console - the grouping was written
 * for learners and stopped describing what an admin sees.
 */
const navSections: {
  heading: string
  headingByRole?: Partial<Record<'Student' | 'Creator' | 'Admin', string>>
  items: NavItem[]
}[] = [
  {
    heading: 'Learn',
    headingByRole: { Admin: 'Platform' },
    items: [
      // Not for creators: their overview is Analytics, and /app sends them there.
      { to: '/app', label: 'Overview', icon: <LayoutGrid className={iconClass} />, roles: ['Student', 'Admin'] },
      // Students only. Nobody else can enrol, so the catalogue is a shop window onto
      // courses they cannot buy. The route still works for anyone who follows a link.
      { to: '/app/browse', label: 'Browse courses', icon: <Compass className={iconClass} />, roles: ['Student'] },
      // Students only. An administrator has no enrolment permissions at all, so the page
      // is not merely empty for them - it can never hold anything.
      { to: '/app/learning', label: 'My learning', icon: <BookOpen className={iconClass} />, roles: ['Student'] },
    ],
  },
  {
    heading: 'Connect',
    items: [
      { to: '/app/chat', label: 'Messages', icon: <MessagesSquare className={iconClass} />, badge: 'messages' },
      // Not for admins: the page lists classes you host or are enrolled in, and an
      // administrator has neither. Platform-wide oversight lives in the admin console,
      // which is a different question than "mine" and needs a different query.
      { to: '/app/live', label: 'Online classes', icon: <Video className={iconClass} />, roles: ['Student', 'Creator'] },
    ],
  },
  {
    heading: 'Teach',
    items: [
      // Creators only, though admins keep the underlying permission: ManageOwnCourses is
      // what lets an admin fix somebody else's course, so it cannot simply be revoked.
      // The studio lists *your own* courses, which is not the job an admin is doing - they
      // reach a course from Platform admin, in context.
      { to: '/app/studio', label: 'Creator studio', icon: <GraduationCap className={iconClass} />, permission: 'ManageOwnCourses', roles: ['Creator'] },
      { to: '/app/studio/analytics', label: 'Analytics', icon: <BarChart3 className={iconClass} />, permission: 'ViewOwnAnalytics' },
    ],
  },
  {
    heading: 'Administer',
    items: [
      // Three worklists, each with a count: an admin can tell from the navigation
      // whether anything needs them without opening anything. Payouts earns its badge
      // now that payments are recorded against earnings - the number is creators still
      // owed money, and it reaches zero when everyone has been paid.
      {
        to: '/app/admin/review', label: 'Review queue',
        icon: <ClipboardCheck className={iconClass} />,
        permission: 'ModerateCourses', badge: 'review',
      },
      {
        to: '/app/admin/reports', label: 'Reports',
        icon: <Flag className={iconClass} />,
        permission: 'ModerateCourses', badge: 'reports',
      },
      {
        to: '/app/admin/payouts', label: 'Payouts',
        icon: <Banknote className={iconClass} />,
        permission: 'ManageSubscriptions', badge: 'payouts',
      },
      // No badge: a transaction log is a record to consult, not work that queues up and
      // clears, so a count beside it would only ever climb.
      {
        to: '/app/admin/payments', label: 'Payments',
        icon: <CreditCard className={iconClass} />,
        permission: 'ManageSubscriptions',
      },
    ],
  },
]

export function AppShell() {
  const { user, signOut, can } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)

  /**
   * Desktop rail collapsed to icons. Remembered, because it is a standing preference
   * about how someone wants their screen divided rather than a per-visit choice - and
   * read lazily so the rail renders at its final width instead of snapping on mount.
   */
  const [railCollapsed, setRailCollapsed] = useState(() => {
    try {
      return localStorage.getItem('nav:collapsed') === '1'
    } catch {
      // Private windows and blocked site data both throw; expanded is the safe default.
      return false
    }
  })

  const toggleRail = () => {
    setRailCollapsed((previous) => {
      const next = !previous
      try {
        localStorage.setItem('nav:collapsed', next ? '1' : '0')
      } catch {
        // A preference that cannot be saved is still worth applying for this session.
      }
      return next
    })
  }

  // Several screens read the user's settings; load them once, here, for the whole app.
  const loadPreferences = usePreferences((state) => state.load)
  useEffect(() => {
    if (user) void loadPreferences()
  }, [user, loadPreferences])

  // Unread badge. Polled on a slow timer as a backstop, and refreshed immediately on a
  // hub event, so it is right the moment a message lands rather than up to a minute later.
  const { connection } = useRealtime()
  const [unreadMessages, setUnreadMessages] = useState(0)
  const refreshUnread = useCallback(() => {
    void chatApi.unreadCount().then(setUnreadMessages).catch(() => {})
  }, [])

  /**
   * Pending work, for the Administer badges.
   *
   * Gated on holding any one of the three permissions rather than on moderation alone:
   * the payout count answers to ManageSubscriptions, and somebody who holds only that
   * would otherwise see an item in the nav with no number beside it. refresh() tolerates
   * a 403 on the endpoints the user cannot reach.
   */
  const canSeeAdminBadges =
    can('ModerateCourses') || can('ManageSubscriptions')
  const pendingReview = useAdminBadges((state) => state.review)
  const pendingReports = useAdminBadges((state) => state.reports)
  const pendingPayouts = useAdminBadges((state) => state.payouts)
  const refreshBadges = useAdminBadges((state) => state.refresh)

  useEffect(() => {
    if (!user || !canSeeAdminBadges) return
    void refreshBadges()
    // Slower than the message poll: a review queue changes in minutes, not seconds.
    // The panels call refresh() themselves the moment they clear something, so this
    // is a backstop for work somebody else did, not the main path.
    const id = window.setInterval(() => void refreshBadges(), 120_000)
    return () => window.clearInterval(id)
    // search as well as pathname, so a screen that keeps its state in the query string
    // still refreshes these on the way past.
  }, [user, canSeeAdminBadges, refreshBadges, location.pathname, location.search])

  useEffect(() => {
    if (!user) return
    refreshUnread()
    const id = window.setInterval(refreshUnread, 60_000)
    return () => window.clearInterval(id)
  }, [user, refreshUnread, location.pathname])

  /**
   * The arrival sound, wired here rather than on the chat page so it reaches someone
   * who is reading a lesson - which is the only time a sound is any use.
   *
   * ThreadBumped is the right signal because the hub sends it to everyone in the
   * conversation except the person who typed it, so this can never chime at you for
   * your own message.
   */
  const soundOn = usePreferences((state) => state.preferences?.soundOnNewMessage ?? true)
  const soundOnRef = useRef(soundOn)
  useEffect(() => {
    soundOnRef.current = soundOn
  })

  useHubEvent(connection, 'ThreadBumped', () => {
    refreshUnread()
    // Read through a ref: useHubEvent captures this callback once, so reading the
    // preference directly would leave it stuck at whatever it was on first render.
    if (soundOnRef.current) playMessageTone()
  })
  useHubEvent(connection, 'MessagesRead', refreshUnread)

  // The extra-details prompt. Asked for here rather than on a page, so it follows the
  // person wherever they land; the server decides whether it is owed at all.
  const [askForDetails, setAskForDetails] = useState(false)
  useEffect(() => {
    if (!user) return
    let active = true
    void accountApi
      .profileDetails()
      .then((form) => active && setAskForDetails(form.required))
      .catch(() => {
        // A prompt is not worth an error message. If this fails they are asked next time.
      })
    return () => {
      active = false
    }
  }, [user])

  if (!user) return null

  const visibleSections = navSections
    .map((section) => ({
      ...section,
      heading: section.headingByRole?.[user.role] ?? section.heading,
      items: section.items.filter(
        (item) =>
          (!item.permission || can(item.permission)) &&
          (!item.roles || item.roles.includes(user.role)),
      ),
    }))
    .filter((section) => section.items.length > 0)

  const badgeFor = (item: NavItem) =>
    item.badge === 'messages' ? unreadMessages
      : item.badge === 'review' ? pendingReview
        : item.badge === 'reports' ? pendingReports
          : item.badge === 'payouts' ? pendingPayouts
            : 0

  const handleSignOut = async () => {
    await signOut()
    navigate('/signin')
  }

  /**
   * The rail, at full width or collapsed to icons.
   *
   * A function rather than one element: the mobile drawer slides over the page and has
   * all the width it needs, so it is always rendered expanded no matter what the desktop
   * rail is set to.
   */
  const renderSidebar = (collapsed: boolean) => (
    <div className="flex h-full flex-col">
      <div className={cn('flex h-16 items-center', collapsed ? 'justify-center gap-1 px-2' : 'px-5')}>
        <Link to="/app" onClick={() => setMobileOpen(false)} aria-label="CourseBridge home">
          <Logo compact={collapsed} />
        </Link>

        {/* Desktop only: the drawer is dismissed rather than collapsed. */}
        <button
          onClick={toggleRail}
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-expanded={!collapsed}
          title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          className={cn(
            'hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-faint',
            'transition hover:bg-sunken hover:text-ink lg:inline-flex',
            !collapsed && 'ml-auto',
          )}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4 scrollbar-slim">
        {visibleSections.map((section) => (
          <div key={section.heading}>
            {collapsed ? (
              // A rule instead of a word: the grouping still reads, and a truncated
              // heading at this width would be noise rather than information.
              <div className="mx-3 mb-2 border-t border-line" aria-hidden />
            ) : (
              <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
                {section.heading}
              </p>
            )}
            <ul className="space-y-0.5">
              {section.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.to === '/app' || item.to === '/app/studio'}
                    onClick={() => setMobileOpen(false)}
                    // The label is the accessible name once it is no longer on screen.
                    title={collapsed ? item.label : undefined}
                    aria-label={collapsed ? item.label : undefined}
                    className={({ isActive }) =>
                      cn(
                        'group relative flex items-center rounded-xl py-2 text-sm font-medium transition',
                        collapsed ? 'justify-center px-0' : 'gap-3 px-3',
                        // `end` on the studio stops Analytics lighting it up as well, but
                        // it also left the course editor with nothing selected at all.
                        // The editor is the studio, so say so.
                        isActive ||
                        (item.to === '/app/studio' &&
                          location.pathname.startsWith('/app/studio/courses'))
                          ? 'bg-teal-600 text-white shadow-sm'
                          : 'text-ink-muted hover:bg-sunken hover:text-ink',
                      )
                    }
                  >
                    {item.icon}

                    {!collapsed && <span className="flex-1">{item.label}</span>}

                    {badgeFor(item) > 0 && (
                      <span
                        aria-label={`${badgeFor(item)} waiting`}
                        // Fixed height with a matching minimum width, so a single digit
                        // is a circle rather than the wide pill that padding alone gave.
                        // Two and three digits grow it sideways into a pill, as they must.
                        //
                        // Collapsed it rides the corner of the icon: there is no row left
                        // to sit at the end of, and a count is the one thing worth keeping
                        // when the labels go.
                        className={cn(
                          'inline-flex items-center justify-center rounded-full',
                          'bg-amber-500 font-bold leading-none text-white',
                          // The two sizes are written as alternatives, never layered.
                          // cn() here is plain clsx, so an h-4 added on top of an h-5
                          // leaves both in the list and the stylesheet picks the winner
                          // per property - which gave a 16x20 oval rather than a circle.
                          collapsed
                            ? 'absolute -right-0.5 -top-0.5 h-4 min-w-[16px] px-1 text-[10px]'
                            : 'h-5 min-w-[20px] px-1.5 text-[11px]',
                        )}
                      >
                        {badgeFor(item) > 99 ? '99+' : badgeFor(item)}
                      </span>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className={cn('border-t border-line', collapsed ? 'p-2' : 'p-3')}>
        <Link
          to="/billing"
          onClick={() => setMobileOpen(false)}
          title={collapsed ? `Plan and billing - ${user.tier}` : undefined}
          aria-label={collapsed ? `Plan and billing, ${user.tier}` : undefined}
          className={cn(
            'mb-2 flex items-center rounded-xl py-2 text-sm font-medium',
            'text-ink-muted transition hover:bg-sunken hover:text-ink',
            collapsed ? 'justify-center px-0' : 'gap-3 px-3',
          )}
        >
          <CreditCard className={iconClass} />
          {!collapsed && (
            <>
              Plan &amp; billing
              <TierBadge tier={user.tier} className="ml-auto" />
            </>
          )}
        </Link>

        {/*
          The avatar stays when the labels go - it is the one thing that tells you which
          account you are in, and it is recognisable at icon size in a way a name is not.
        */}
        <div
          className={cn(
            'flex items-center rounded-xl py-2',
            collapsed ? 'flex-col gap-2 px-0' : 'gap-3 px-3',
          )}
        >
          <Avatar name={user.fullName} src={user.avatarUrl} size="sm" />

          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">{user.fullName}</p>
              <p className="truncate text-xs text-ink-faint">{user.role}</p>
            </div>
          )}

          <button
            onClick={handleSignOut}
            aria-label="Sign out"
            title={collapsed ? 'Sign out' : undefined}
            className="rounded-lg p-1.5 text-ink-faint transition hover:bg-sunken hover:text-ink"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-canvas">
      {/* Desktop rail */}
      {/* Desktop rail. Width is animated so the page reflows with it, like the lesson list. */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden border-r border-line bg-surface',
          'transition-[width] duration-300 ease-out lg:block',
          railCollapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        {renderSidebar(railCollapsed)}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-stage-900/35" onClick={() => setMobileOpen(false)} />
          {/* Always expanded: the drawer has the width, and collapsing it would leave
              a 72px strip floating over the page. */}
          <aside className="absolute inset-y-0 left-0 w-72 bg-surface shadow-lift">
            {renderSidebar(false)}
          </aside>
        </div>
      )}

      <div className={cn('transition-[padding] duration-300 ease-out', railCollapsed ? 'lg:pl-[72px]' : 'lg:pl-64')}>
        <header
          className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line
                     bg-canvas/85 px-4 backdrop-blur-md sm:px-6 lg:px-8"
        >
          <button
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation"
            className="rounded-lg p-2 text-ink-muted transition hover:bg-sunken lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="lg:hidden">
            <Logo compact />
          </div>

          <div className="ml-auto flex items-center gap-2">
            <NotificationBell />
            <Link
              to="/app/settings"
              className={cn(
                'rounded-lg p-2 transition hover:bg-sunken',
                location.pathname === '/app/settings' ? 'text-teal-700' : 'text-ink-muted',
              )}
              aria-label="Settings"
            >
              <Settings className="h-[18px] w-[18px]" />
            </Link>
            <Avatar name={user.fullName} src={user.avatarUrl} size="sm" />
          </div>
        </header>

        <main className="px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>

      <ProfileDetailsModal
        open={askForDetails}
        onClose={() => setAskForDetails(false)}
      />

      <LearningFab role={user.role} />
      <LearningDrawer />
    </div>
  )
}

/** Shared page header used by every screen inside the shell. */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string
  description?: string
  actions?: React.ReactNode
  eyebrow?: string
}) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-teal-700">
            {eyebrow}
          </p>
        )}
        <h1 className="font-display text-[26px] font-semibold leading-tight tracking-tight text-ink sm:text-[30px]">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-ink-muted">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}
