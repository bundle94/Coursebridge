import { create } from 'zustand'
import { authApi } from '../api/endpoints'
import { onSessionExpired, refreshSession, setAccessToken } from '../api/client'
import { usePreferences } from './preferences'
import type { Permission, SubscriptionTier, UserProfile } from '../lib/types'

interface AuthState {
  user: UserProfile | null
  /** False until the silent refresh on boot has settled, so routes do not flash. */
  ready: boolean
  signIn: (email: string, password: string, rememberMe: boolean) => Promise<UserProfile>
  signOut: () => Promise<void>
  setSession: (token: string, user: UserProfile) => void
  refreshProfile: () => Promise<void>
  restore: () => Promise<void>
  can: (permission: Permission) => boolean
  tierAtLeast: (tier: SubscriptionTier) => boolean
}

const tierRank: Record<SubscriptionTier, number> = { Free: 0, Pro: 1, Ultimate: 2 }

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  ready: false,

  setSession: (token, user) => {
    setAccessToken(token)
    set({ user })
  },

  signIn: async (email, password, rememberMe) => {
    const result = await authApi.login(email, password, rememberMe)
    setAccessToken(result.accessToken)
    set({ user: result.user })
    return result.user
  },

  signOut: async () => {
    try {
      await authApi.logout()
    } finally {
      setAccessToken(null)
      set({ user: null })
      usePreferences.getState().clear()
    }
  },

  refreshProfile: async () => {
    const user = await authApi.me()
    set({ user })
  },

  /**
   * Boot path: ask the server to mint a fresh access token from the refresh cookie.
   * Succeeds only when the cookie survived, which is exactly the "remember me" case
   * after a browser restart.
   */
  restore: async () => {
    // Goes through the shared single-flight refresh, so StrictMode's double-invoked effect
    // cannot race two rotations against each other and revoke its own token.
    const result = await refreshSession()
    set(result ? { user: result.user, ready: true } : { user: null, ready: true })
  },

  can: (permission) => get().user?.permissions.includes(permission) ?? false,

  tierAtLeast: (tier) => {
    const current = get().user?.tier
    return current ? tierRank[current] >= tierRank[tier] : false
  },
}))

// A refresh failure mid-session drops the user back to signed-out state.
onSessionExpired(() => {
  setAccessToken(null)
  useAuth.setState({ user: null })
  usePreferences.getState().clear()
})
