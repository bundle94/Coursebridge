import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/cn'

export interface SelectOption<T extends string> {
  value: T
  label: string
}

/**
 * A styled single-choice dropdown.
 *
 * A native <select> is the right default and is used elsewhere in the app - its popup is
 * drawn by the operating system, which no stylesheet can reach. This one exists where the
 * list itself has to match the product's own styling, and pays for that with the keyboard
 * and ARIA behaviour the native control gives away for free.
 */
export function Select<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  id,
  className,
  align = 'right',
  disabled,
  full,
  sizing = 'compact',
}: {
  value: T
  options: SelectOption<T>[]
  onChange: (value: T) => void
  ariaLabel?: string
  id?: string
  className?: string
  /** Which edge the panel lines up with, so it cannot hang off a narrow container. */
  align?: 'left' | 'right'
  disabled?: boolean
  /** Panel matches the trigger's width, for a field rather than a toolbar control. */
  full?: boolean
  /**
   * "compact" suits a toolbar; "field" matches the height and type size of a text input,
   * for when the two sit side by side and a shorter control looks like a mistake.
   */
  sizing?: 'compact' | 'field'
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(() => Math.max(0, options.findIndex((o) => o.value === value)))
  const wrap = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const typed = useRef({ text: '', at: 0 })
  const listId = useId()

  const selected = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) return

    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  useEffect(() => {
    if (!open) return
    list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  const show = () => {
    // Always start on what is currently chosen. Arrowing open and finding the highlight
    // somewhere else entirely is the kind of thing that makes a custom control feel broken.
    setActive(Math.max(0, options.findIndex((o) => o.value === value)))
    setOpen(true)
  }

  const choose = (index: number) => {
    const option = options[index]
    if (!option) return
    onChange(option.value)
    setOpen(false)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case 'Escape':
        setOpen(false)
        break
      case 'ArrowDown':
      case 'ArrowUp': {
        e.preventDefault()
        if (!open) {
          show()
          break
        }
        const step = e.key === 'ArrowDown' ? 1 : -1
        setActive((i) => (i + step + options.length) % options.length)
        break
      }
      case 'Home':
        if (open) { e.preventDefault(); setActive(0) }
        break
      case 'End':
        if (open) { e.preventDefault(); setActive(options.length - 1) }
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        if (open) choose(active)
        else show()
        break
      case 'Tab':
        setOpen(false)
        break
      default: {
        if (e.key.length !== 1 || e.metaKey || e.ctrlKey || e.altKey) break
        e.preventDefault()

        // Letters typed close together build a prefix; a pause starts a new one. This is
        // what a native <select> does, and a long list is unusable without it.
        const now = Date.now()
        typed.current = {
          text: now - typed.current.at < 700 ? typed.current.text + e.key : e.key,
          at: now,
        }

        const prefix = typed.current.text.toLowerCase()
        const from = options.findIndex((o) => o.label.toLowerCase().startsWith(prefix))
        if (from === -1) break

        if (!open) show()
        setActive(from)
      }
    }
  }

  return (
    <div ref={wrap} className={cn('relative', className)}>
      <button
        type="button"
        id={id}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className={cn(
          'flex w-full items-center justify-between gap-3 rounded-xl border bg-surface',
          'text-left text-ink transition',
          sizing === 'field' ? 'px-3.5 py-2.5 text-[15px]' : 'px-3.5 py-2 text-[13.5px]',
          'disabled:cursor-not-allowed disabled:text-ink-faint',
          open
            ? 'border-teal-600 ring-4 ring-teal-500/15'
            : 'border-line hover:border-teal-300',
        )}
      >
        <span className="truncate">{selected?.label ?? 'Select'}</span>
        <ChevronDown
          className={cn('h-4 w-4 shrink-0 text-ink-faint transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>

      {open && (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          aria-activedescendant={`${listId}-${active}`}
          tabIndex={-1}
          className={cn(
            'absolute z-30 mt-2 max-h-72 overflow-y-auto rounded-xl border border-line',
            'bg-surface py-1.5 shadow-lift',
            full ? 'w-full' : 'min-w-full',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          {options.map((option, i) => {
            const isSelected = option.value === value
            return (
              <li
                key={option.value}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={isSelected}
                // onMouseMove, not onMouseEnter: typing scrolls the list under a
                // stationary pointer, which fires enter events and would yank the
                // highlight onto whatever happened to slide beneath the cursor.
                onMouseMove={() => setActive(i)}
                onClick={() => choose(i)}
                className={cn(
                  'cursor-pointer truncate px-3.5 py-2 text-[13.5px] transition-colors',
                  i === active && 'bg-teal-50',
                  isSelected ? 'font-medium text-teal-700' : 'text-ink',
                )}
              >
                {option.label}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
