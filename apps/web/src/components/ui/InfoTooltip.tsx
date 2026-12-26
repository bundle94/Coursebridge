import { useEffect, useId, useRef, useState } from 'react'
import { HelpCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { cn } from '../../lib/cn'

/**
 * A "?" that explains something on hover.
 *
 * Opens on hover and on keyboard focus, and toggles on click so it is reachable on a
 * touch screen, where hover does not exist. The panel is anchored to the right edge
 * rather than centred: this sits at the end of a header row, and a centred panel would
 * hang off the side of the card.
 */
export function InfoTooltip({
  title,
  children,
  label = 'More information',
  className,
  trigger,
  placement = 'top',
  align = 'right',
  action,
}: {
  title: string
  children: React.ReactNode
  /** Accessible name for the built-in "?" trigger. */
  label?: string
  className?: string
  /**
   * Wrap an existing control instead of showing a "?" beside it. Use this where the
   * explanation belongs to a button that is already there - three extra question marks
   * in a composer row is worse than no explanation at all. The control keeps its own
   * click behaviour; this only adds the hover panel around it.
   */
  trigger?: React.ReactNode
  /** Which side the panel opens on. Below, where opening upwards would leave the pane. */
  placement?: 'top' | 'bottom'
  align?: 'left' | 'right'
  /**
   * A way out of the explanation. The panel stays open while the pointer is inside it,
   * so the link is reachable - a tooltip that vanishes on the way to its own button
   * would be worse than having no button.
   */
  action?: { label: string; to: string }
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const wrap = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!open) return
    // A tap opened it, so a tap anywhere else should close it.
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <span
      ref={wrap}
      className={cn('relative inline-flex', className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      // Capture, so focus reaching anything inside a wrapped control still opens it.
      onFocusCapture={() => setOpen(true)}
      onBlurCapture={() => setOpen(false)}
    >
      {trigger ?? (
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="rounded-full text-ink-faint transition hover:text-ink
                   focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
      >
        <HelpCircle className="h-4 w-4" />
      </button>
      )}

      {open && (
        <span
          id={id}
          role="tooltip"
          className={cn(
            'absolute z-30 w-[270px] rounded-xl bg-stage-900 px-4 py-3 text-left shadow-lift',
            placement === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          <span className="block font-display text-[14px] font-semibold text-white">{title}</span>
          <span className="mt-1 block text-[13px] leading-relaxed text-white/75">{children}</span>

          {action && (
            <Link
              to={action.to}
              className="mt-3 inline-flex h-9 items-center justify-center rounded-xl bg-amber-500
                         px-4 text-[13.5px] font-medium text-white transition hover:bg-amber-600"
            >
              {action.label}
            </Link>
          )}
        </span>
      )}
    </span>
  )
}
