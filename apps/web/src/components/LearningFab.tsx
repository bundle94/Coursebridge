import { GraduationCap } from 'lucide-react'
import { useLearningDrawer } from '../store/learningDrawer'

/**
 * Opens My learning from anywhere.
 *
 * Only for people who have learning to open: an administrator enrols in nothing, and a
 * creator's own courses live in the studio, so for them it would be a permanent button
 * onto an empty drawer.
 */
export function LearningFab({ role }: { role: string }) {
  const show = useLearningDrawer((s) => s.show)

  if (role !== 'Student') return null

  return (
    <button
      type="button"
      onClick={show}
      aria-label="Open my learning"
      className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center
                 rounded-2xl bg-teal-700 text-white shadow-lift transition
                 hover:-translate-y-0.5 hover:bg-teal-800 active:translate-y-0
                 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-500/30"
    >
      <GraduationCap className="h-6 w-6" />
    </button>
  )
}
