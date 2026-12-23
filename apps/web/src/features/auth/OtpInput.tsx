import { useEffect, useRef } from 'react'
import { cn } from '../../lib/cn'

/**
 * Six single-character boxes behaving as one field: typing advances, backspace
 * retreats, and a pasted code fills the whole row.
 */
export function OtpInput({
  value,
  onChange,
  onComplete,
  disabled,
  invalid,
}: {
  value: string
  onChange: (next: string) => void
  onComplete?: (code: string) => void
  disabled?: boolean
  invalid?: boolean
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([])

  useEffect(() => {
    refs.current[0]?.focus()
  }, [])

  const setCharAt = (index: number, char: string) => {
    const next = value.padEnd(6, ' ').split('')
    next[index] = char
    const joined = next.join('').replace(/\s/g, '').slice(0, 6)
    onChange(joined)
    return joined
  }

  const handleChange = (index: number, raw: string) => {
    const digits = raw.replace(/\D/g, '')
    if (!digits) return

    if (digits.length > 1) {
      // Pasted or autofilled: spread across the remaining boxes.
      const code = (value.slice(0, index) + digits).slice(0, 6)
      onChange(code)
      refs.current[Math.min(code.length, 5)]?.focus()
      if (code.length === 6) onComplete?.(code)
      return
    }

    const code = setCharAt(index, digits)
    if (index < 5) refs.current[index + 1]?.focus()
    if (code.length === 6) onComplete?.(code)
  }

  const handleKeyDown = (index: number, event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace') {
      event.preventDefault()
      if (value[index]) {
        onChange(value.slice(0, index) + value.slice(index + 1))
      } else if (index > 0) {
        onChange(value.slice(0, index - 1) + value.slice(index))
        refs.current[index - 1]?.focus()
      }
    }
    if (event.key === 'ArrowLeft' && index > 0) refs.current[index - 1]?.focus()
    if (event.key === 'ArrowRight' && index < 5) refs.current[index + 1]?.focus()
  }

  return (
    <div className="flex justify-between gap-2" role="group" aria-label="Six digit verification code">
      {Array.from({ length: 6 }).map((_, index) => (
        <input
          key={index}
          ref={(el) => {
            refs.current[index] = el
          }}
          value={value[index] ?? ''}
          onChange={(e) => handleChange(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onFocus={(e) => e.target.select()}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          aria-label={`Digit ${index + 1}`}
          className={cn(
            'h-14 w-full rounded-xl border bg-surface text-center font-display text-2xl font-semibold',
            'text-ink transition focus:outline-none focus:ring-4',
            invalid
              ? 'border-amber-400 focus:border-amber-500 focus:ring-amber-500/15'
              : 'border-line focus:border-teal-500 focus:ring-teal-500/12',
            disabled && 'bg-sunken text-ink-faint',
          )}
        />
      ))}
    </div>
  )
}
