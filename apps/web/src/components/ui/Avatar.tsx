import { cn } from '../../lib/cn'
// Resolved here rather than at each of the many call sites. An uploaded avatar is a path
// relative to the API; left alone it resolves against the web origin, where the dev
// server's SPA fallback hands back index.html and the image silently breaks. Absolute
// URLs - the seeded avatars are one - pass through untouched.
import { resolveMedia } from '../../lib/media'
import { initials } from '../../lib/format'

interface AvatarProps {
  name: string
  src?: string | null
  size?: 'xs' | 'sm' | 'md' | 'cta' | 'lg' | 'xl'
  className?: string
  ring?: boolean
}

const sizes = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  /** 48px, to stand level with a size="lg" Button. Named for the job, not the scale. */
  cta: 'h-12 w-12 text-sm',
  lg: 'h-14 w-14 text-base',
  xl: 'h-20 w-20 text-xl',
}

/**
 * Falls back to initials on a deterministic tint, so a roster of people without
 * photos still reads as distinct faces.
 */
export function Avatar({ name, src, size = 'md', className, ring }: AvatarProps) {
  const tints = [
    'bg-teal-100 text-teal-800',
    'bg-amber-100 text-amber-800',
    'bg-teal-600 text-white',
    'bg-stage-700 text-white',
    'bg-amber-200 text-amber-900',
  ]
  const tint = tints[[...name].reduce((acc, c) => acc + c.charCodeAt(0), 0) % tints.length]

  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold',
        sizes[size],
        !src && tint,
        ring && 'ring-2 ring-surface',
        className,
      )}
      title={name}
    >
      {src ? (
        <img src={resolveMedia(src)} alt="" className="h-full w-full object-cover" />
      ) : (
        <span aria-hidden>{initials(name)}</span>
      )}
      <span className="sr-only">{name}</span>
    </span>
  )
}
