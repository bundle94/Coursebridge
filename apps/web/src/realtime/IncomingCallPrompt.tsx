import { motion } from 'framer-motion'
import { Phone, PhoneOff, Volume2 } from 'lucide-react'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import type { IncomingCall } from './RealtimeProvider'

/**
 * The app-wide incoming call prompt. Rendered by RealtimeProvider above every page,
 * so it appears no matter where the user is when the call arrives.
 */
export function IncomingCallPrompt({
  call,
  onAnswer,
  onDecline,
}: {
  call: IncomingCall
  onAnswer: () => void
  onDecline: () => void
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 28, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
      role="alertdialog"
      aria-live="assertive"
      aria-label={`Incoming video call from ${call.callerName}`}
      className="fixed inset-x-4 bottom-5 z-[70] mx-auto w-auto max-w-[420px] rounded-2xl border
                 border-line bg-surface p-5 shadow-lift sm:inset-x-auto sm:right-5 sm:w-[420px]"
    >
      <div className="flex items-center gap-3.5">
        <div className="relative shrink-0">
          <span className="absolute inset-0 animate-pulse-ring rounded-full bg-teal-500/40" aria-hidden />
          <Avatar name={call.callerName} src={call.callerAvatarUrl} size="lg" className="relative" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[17px] font-semibold text-ink">{call.callerName}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[13.5px] text-ink-muted">
            <Volume2 className="h-3.5 w-3.5 text-teal-600" aria-hidden />
            Incoming video call
          </p>
        </div>
      </div>

      <div className="mt-4 flex gap-2">
        <Button
          variant="danger"
          className="flex-1"
          icon={<PhoneOff className="h-4 w-4" />}
          onClick={onDecline}
        >
          Decline
        </Button>
        <Button className="flex-1" icon={<Phone className="h-4 w-4" />} onClick={onAnswer}>
          Answer
        </Button>
      </div>
    </motion.div>
  )
}
