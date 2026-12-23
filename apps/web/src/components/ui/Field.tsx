import { forwardRef, type InputHTMLAttributes, type TextareaHTMLAttributes, useId } from 'react'
import { cn } from '../../lib/cn'

interface BaseProps {
  label?: string
  hint?: string
  error?: string | null
  /**
   * Rendered beside the label - a tooltip trigger, usually. Kept as a sibling of the
   * <label> rather than inside it: a button within a label steals the click that should
   * be focusing the field.
   */
  labelAccessory?: React.ReactNode
}

type InputProps = BaseProps & InputHTMLAttributes<HTMLInputElement>

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, className, id, labelAccessory, ...rest },
  ref,
) {
  const autoId = useId()
  const inputId = id ?? autoId

  return (
    <div className="w-full">
      {label && (
        labelAccessory ? (
          <span className="flex items-center gap-1.5">
            <label htmlFor={inputId} className="label">
              {label}
            </label>
            {/* The label carries its own bottom margin; nudge the accessory to match. */}
            <span className="mb-1.5 flex items-center">{labelAccessory}</span>
          </span>
        ) : (
          <label htmlFor={inputId} className="label">
            {label}
          </label>
        )
      )}
      <input
        ref={ref}
        id={inputId}
        aria-invalid={!!error}
        aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
        className={cn('field', error && 'field-error', className)}
        {...rest}
      />
      {error ? (
        <p id={`${inputId}-error`} className="mt-1.5 text-[13px] font-medium text-amber-700">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="mt-1.5 text-[13px] text-ink-faint">
          {hint}
        </p>
      ) : null}
    </div>
  )
})

type TextareaProps = BaseProps & TextareaHTMLAttributes<HTMLTextAreaElement>

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hint, error, className, id, labelAccessory: _unused, ...rest },
  ref,
) {
  const autoId = useId()
  const fieldId = id ?? autoId

  return (
    <div className="w-full">
      {label && (
        <label htmlFor={fieldId} className="label">
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={fieldId}
        aria-invalid={!!error}
        className={cn('field resize-y min-h-[96px] leading-relaxed', error && 'field-error', className)}
        {...rest}
      />
      {error ? (
        <p className="mt-1.5 text-[13px] font-medium text-amber-700">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-[13px] text-ink-faint">{hint}</p>
      ) : null}
    </div>
  )
})

export function Checkbox({
  label,
  description,
  className,
  ...rest
}: { label: string; description?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  return (
    <label
      htmlFor={id}
      className={cn('flex cursor-pointer items-start gap-3 select-none', className)}
    >
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 h-[18px] w-[18px] shrink-0 cursor-pointer rounded-[5px] border-line text-teal-600
                   transition focus:ring-2 focus:ring-teal-500/30 focus:ring-offset-0"
        {...rest}
      />
      <span className="text-sm">
        <span className="font-medium text-ink">{label}</span>
        {description && <span className="block text-[13px] text-ink-faint">{description}</span>}
      </span>
    </label>
  )
}
