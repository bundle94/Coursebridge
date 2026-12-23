import { useCallback, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  BarChart3, BookOpen, Compass, CreditCard, GraduationCap, LayoutGrid,
  LogOut, Menu, MessagesSquare, Settings, Video,
} from 'lucide-react'
import { useAuth } from '../store/auth'
import { usePreferences } from '../store/preferences'
import { ProfileDetailsModal } from '../features/profile/ProfileDetailsModal'
import { LearningDrawer } from '../features/learn/LearningDrawer'
import { LearningFab } from './LearningFab'
import { accountApi, chatApi } from '../api/endpoints'
import { useHubEvent } from '../hooks/useHubConnection'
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
      { to: '/app', label: 'Overview', icon: <LayoutGrid className={iconClass} /> },
      { to: '/app/browse', label: 'Browse courses', icon: <Compass className={iconClass} /> },
      // Students only. An administrator has no enrolment permissions at all, so the page
      // is not merely empty for them - it can never hold anything.
      { to: '/app/learning', label: 'My learning', icon: <BookOpen className={iconClass} />, roles: ['Student'] },
    ],
  },
  {
    heading: 'Connect',
    items: [
      { to: '/app/chat', label: 'Messages', icon: <MessagesSquare className={iconClass} /> },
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
  // No "Administer" section: an administrator's Overview *is* the admin console, so a
  // second link to the same page would just be a duplicate of where they already are.
]

export function AppShell() {
  const { user, signOut, can } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)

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

  useEffect(() => {
    if (!user) return
    refreshUnread()
    const id = window.setInterval(refreshUnread, 60_000)
    return () => window.clearInterval(id)
  }, [user, refreshUnread, location.pathname])

  useHubEvent(connection, 'ThreadBumped', refreshUnread)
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

  const handleSignOut = async () => {
    await signOut()
    navigate('/signin')
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5">
        <Link to="/app" onClick={() => setMobileOpen(false)}>
          <Logo />
        </Link>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4 scrollbar-slim">
        {visibleSections.map((section) => (
          <div key={section.heading}>
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
              {section.heading}
            </p>
            <ul className="space-y-0.5">
              {section.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.to === '/app' || item.to === '/app/studio'}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'group flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition',
                        isActive
                          ? 'bg-teal-600 text-white shadow-sm'
                          : 'text-ink-muted hover:bg-sunken hover:text-ink',
                      )
                    }
                  >
                    {item.icon}
                    <span className="flex-1">{item.label}</span>
                    {item.to === '/app/chat' && unreadMessages > 0 && (
                      <span
                        aria-label={`${unreadMessages} unread`}
                        className="min-w-[20px] rounded-full bg-amber-500 px-1.5 py-0.5 text-center
                                   text-[11px] font-bold leading-none text-white"
                      >
                        {unreadMessages > 99 ? '99+' : unreadMessages}
                      </span>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-line p-3">
        <Link
          to="/billing"
          onClick={() => setMobileOpen(false)}
          className="mb-2 flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium
                     text-ink-muted transition hover:bg-sunken hover:text-ink"
        >
          <CreditCard className={iconClass} />
          Plan &amp; billing
          <TierBadge tier={user.tier} className="ml-auto" />
        </Link>

        <div className="flex items-center gap-3 rounded-xl px-3 py-2">
          <Avatar name={user.fullName} src={user.avatarUrl} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink">{user.fullName}</p>
            <p className="truncate text-xs text-ink-faint">{user.role}</p>
          </div>
          <button
            onClick={handleSignOut}
            aria-label="Sign out"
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
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line bg-surface lg:block">
        {sidebar}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-stage-900/35" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-surface shadow-lift">{sidebar}</aside>
        </div>
      )}

      <div className="lg:pl-64">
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
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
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
