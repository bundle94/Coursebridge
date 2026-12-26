import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../../lib/cn'

/**
 * A panel that slides in from the right and runs the full height of the viewport.
 *
 * Separate from <Modal> rather than a variant of it: a centred dialog and an edge-anchored
 * sheet share only the scrim and the Escape handling, and every other line - position,
 * radius, animation axis, height, how the body scrolls - differs.
 *
 * Width is a percentage of the viewport on a wide screen and the whole of it on a narrow
 * one, where 40% would be unreadable.
 */
export function Drawer({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  widthPercent = 40,
  minWidth = 380,
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: React.ReactNode
  /**
   * Pinned below the scrolling body - actions stay put however long the form is. Kept
   * out of `children` deliberately: inside the scroll area they would sit under the fold
   * on a tall form, which is exactly where someone looks for Save and does not find it.
   */
  footer?: React.ReactNode
  /** Share of the viewport width, applied from the `sm` breakpoint up. */
  widthPercent?: number
  /** Floor in pixels, so the panel stays usable on a small laptop. */
  minWidth?: number
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    // The page behind must not scroll while the sheet is over it.
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  // Portalled for the same reason as Modal: a fixed overlay nested inside a transformed
  // ancestor is positioned against that ancestor, not the viewport.
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-stage-900/45"
          />

          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            style={{ width: `min(100vw, max(${minWidth}px, ${widthPercent}vw))` }}
            className={cn(
              'absolute inset-y-0 right-0 flex max-w-full flex-col',
              'border-l border-line bg-surface shadow-lift',
            )}
          >
            <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold text-ink">{title}</h2>
                {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
              </div>
              <button
                onClick={onClose}
                aria-label="Close"
                className="-mr-1 -mt-1 shrink-0 rounded-lg p-1.5 text-ink-faint transition hover:bg-sunken hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            {/* Only the body scrolls, so the header and footer stay put on a long list. */}
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>

            {footer && (
              <div className="shrink-0 border-t border-line bg-surface px-6 py-4">{footer}</div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
