/** 4210 -> "1h 10m", 740 -> "12m", 45 -> "45s" */
export const duration = (totalSeconds: number) => {
  if (!totalSeconds) return '—'
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  if (hours > 0) return minutes ? `${hours}h ${minutes}m` : `${hours}h`
  if (minutes > 0) return `${minutes}m`
  return `${totalSeconds}s`
}

/** Clock format for the video player: 185 -> "3:05" */
export const clock = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export const money = (amount: number, currency = 'EUR') =>
  new Intl.NumberFormat('en-IE', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount)

export const bytes = (value: number) => {
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')

export const relativeTime = (iso: string) => {
  const then = new Date(iso).getTime()
  const diff = Date.now() - then
  const minutes = Math.round(diff / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days}d ago`
  return new Date(iso).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' })
}

/** Just the day, for a column where the time of day means nothing. */
export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', year: 'numeric' })

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IE', {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  })

/**
 * Formats an instant in a specific zone. Used for anything with a real-world appointment
 * attached - class start times above all, where reading a time in the wrong zone means
 * missing the class.
 */
export const dateTimeIn = (iso: string, timeZone?: string) =>
  new Date(iso).toLocaleString('en-IE', {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    ...(timeZone ? { timeZone } : {}),
  })

/** Short zone name for the current locale, e.g. "GMT+1". */
export const timeZoneLabel = (timeZone: string) => {
  try {
    const parts = new Intl.DateTimeFormat('en-IE', { timeZone, timeZoneName: 'short' })
      .formatToParts(new Date())
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? timeZone
  } catch {
    return timeZone
  }
}

/**
 * Elapsed watch time: "4h 20m", or "18m" when there is no hour to show. Distinct from
 * `duration`, which formats a course's runtime.
 */
export const watchTime = (seconds: number) => {
  if (seconds < 60) return `${seconds}s`
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.round((seconds % 3600) / 60)
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`
}
