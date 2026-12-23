import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { useToasts, type ToastTone } from '../../store/toast'

const icons: Record<ToastTone, React.ReactNode> = {
  success: <CheckCircle2 className="h-[18px] w-[18px] text-teal-600" />,
  error: <AlertTriangle className="h-[18px] w-[18px] text-amber-600" />,
  info: <Info className="h-[18px] w-[18px] text-ink-muted" />,
}

export function Toaster() {
  const { toasts, dismiss } = useToasts()

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, x: 24, scale: 0.97 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 24, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            role="status"
            className="pointer-events-auto flex items-start gap-3 rounded-xl border border-line bg-surface
                       px-4 py-3 shadow-lift"
          >
            <span className="mt-px shrink-0">{icons[t.tone]}</span>
            <p className="flex-1 text-sm leading-snug text-ink">{t.message}</p>
            <button
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss"
              className="shrink-0 rounded-md p-0.5 text-ink-faint transition hover:bg-sunken hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
