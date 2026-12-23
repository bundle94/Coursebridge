import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../store/auth'
import { Logo } from '../components/Logo'
import type { Permission } from '../lib/types'

export function BootGate({ children }: { children: React.ReactNode }) {
  const ready = useAuth((s) => s.ready)

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="animate-pulse">
          <Logo />
        </div>
      </div>
    )
  }

  return <>{children}</>
}

export function RequireAuth() {
  const user = useAuth((s) => s.user)
  const location = useLocation()

  if (!user) return <Navigate to="/signin" replace state={{ from: location.pathname }} />
  return <Outlet />
}

/** Route-level permission gate. Unlike UpgradePrompt this bounces rather than explains. */
export function RequirePermission({ permission }: { permission: Permission }) {
  const can = useAuth((s) => s.can)
  if (!can(permission)) return <Navigate to="/app" replace />
  return <Outlet />
}

export function RedirectIfSignedIn() {
  const user = useAuth((s) => s.user)
  if (user) return <Navigate to="/app" replace />
  return <Outlet />
}
