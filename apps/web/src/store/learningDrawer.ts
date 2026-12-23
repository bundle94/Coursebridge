import { create } from 'zustand'

interface LearningDrawerState {
  open: boolean
  show: () => void
  hide: () => void
}

/**
 * Whether the My learning slide-over is showing.
 *
 * In a store rather than component state because two unrelated places open it - the
 * floating button in the shell and the overview's own button - while the drawer itself is
 * mounted once, in the shell. Passing a setter down to both would mean two instances or a
 * prop threaded through the router.
 */
export const useLearningDrawer = create<LearningDrawerState>((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
}))
