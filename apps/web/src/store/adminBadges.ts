import { create } from 'zustand'
import { adminApi, moderationApi } from '../api/endpoints'

interface AdminBadgeState {
  review: number
  reports: number
  payouts: number
  /**
   * Re-reads the counts. Called by the nav on a slow timer, and by the panels themselves
   * the moment they clear something.
   *
   * The panels have to tell us because each of these screens acts in place: resolving a
   * report or recording a payout navigates nowhere, so nothing else would know the number
   * had changed, and a badge still reading "1" over an empty list is how people learn to
   * stop believing badges.
   */
  refresh: () => Promise<void>
}

export const useAdminBadges = create<AdminBadgeState>((set) => ({
  review: 0,
  reports: 0,
  payouts: 0,
  refresh: async () => {
    // Each is permission-gated, and an admin may hold some and not others - a 403 on one
    // must not take the others down with it.
    const [review, reports, payouts] = await Promise.all([
      moderationApi.pendingCount().catch(() => null),
      adminApi.openReportCount().catch(() => null),
      adminApi.payoutCount().catch(() => null),
    ])
    // A failed request leaves the last known figure alone rather than showing zero,
    // which would read as "nothing to do".
    set((state) => ({
      review: review ?? state.review,
      reports: reports ?? state.reports,
      payouts: payouts ?? state.payouts,
    }))
  },
}))
