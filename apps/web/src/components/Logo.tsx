import { cn } from '../lib/cn'

/** The mark is two offset spans bridging a gap - the "bridge" in CourseBridge. */
export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <svg viewBox="0 0 32 32" className="h-7 w-7 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="9" className="fill-teal-600" />
        <path
          d="M8 20.5c0-4.1 3.3-7.4 7.4-7.4h1.2c4.1 0 7.4 3.3 7.4 7.4"
          className="stroke-teal-100"
          strokeWidth="2.4"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="8" cy="20.5" r="2.6" className="fill-amber-400" />
        <circle cx="24" cy="20.5" r="2.6" className="fill-teal-100" />
      </svg>
      {!compact && (
        <span className="font-display text-[17px] font-semibold tracking-tight text-ink">
          Course<span className="text-teal-600">Bridge</span>
        </span>
      )}
    </span>
  )
}
