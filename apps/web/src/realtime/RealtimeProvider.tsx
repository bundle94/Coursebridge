import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet } from 'react-router-dom'
import type { HubConnection } from '@microsoft/signalr'
import { useHubConnection, useHubEvent, type HubStatus } from '../hooks/useHubConnection'
import { Ringtone, TitleFlasher } from '../lib/ringtone'
import { pageIsHidden, showCallNotification, type CallNotificationHandle } from '../lib/notifications'
import { useAuth } from '../store/auth'
import { toast } from '../store/toast'
import { IncomingCallPrompt } from './IncomingCallPrompt'
import { CallOverlay, type CallRole } from '../features/chat/CallOverlay'
import type { ChatMessage } from '../lib/types'

/** Fallback if the hub's answer is somehow missing; the server's value normally wins. */
const DEFAULT_RING_SECONDS = 45

export interface IncomingCall {
  threadId: string
  callerId: string
  callerName: string
  callerAvatarUrl?: string | null
  /** Set by the hub, so both ends give up at the same moment. */
  ringSeconds: number
}

interface ActiveCall {
  threadId: string
  role: CallRole
  peerName: string
  peerAvatarUrl?: string | null
  ringSeconds: number
}

interface RealtimeValue {
  connection: HubConnection | null
  status: HubStatus
  /** Place an outgoing call on a thread. Throws a readable message if the hub refuses. */
  startCall: (threadId: string, peerName: string, peerAvatarUrl?: string | null) => Promise<void>
  activeCall: ActiveCall | null
  incomingCall: IncomingCall | null
  /** Incremented whenever a message lands outside the open thread, so the chat page can refetch. */
  messageSignal: number
}

const RealtimeContext = createContext<RealtimeValue | null>(null)

export function useRealtime(): RealtimeValue {
  const value = use(RealtimeContext)
  if (!value) {
    throw new Error('useRealtime must be used inside RealtimeProvider')
  }
  return value
}

/**
 * Holds the single chat-hub connection for the whole signed-in app.
 *
 * It lives here rather than on the chat page so an incoming call reaches the user
 * wherever they are — watching a lesson, browsing the catalogue, anywhere.
 */
export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { user, can } = useAuth()

  // Everyone who can chat needs the connection; the call ring rides on the same hub.
  const chatPermission = user?.role === 'Student' ? 'ChatWithEnrolledCreator' : 'ChatWithEnrolledStudents'
  const enabled = !!user && can(chatPermission)

  const { connection, status } = useHubConnection('/hubs/chat', enabled)

  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null)
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null)
  const [messageSignal, setMessageSignal] = useState(0)

  const ringtone = useRef(new Ringtone())
  const flasher = useRef(new TitleFlasher())
  const notification = useRef<CallNotificationHandle | null>(null)

  const answerRef = useRef<() => void>(() => undefined)

  // Ring while a call is pending and nothing else is already on screen.
  useEffect(() => {
    const tone = ringtone.current
    const title = flasher.current

    if (incomingCall && !activeCall) {
      void tone.start()
      title.start(`📞 ${incomingCall.callerName} is calling…`)

      // Only raise an OS notification when the page is not actually being looked at;
      // the in-app prompt already covers a visible tab.
      if (pageIsHidden()) {
        notification.current = showCallNotification({
          callerName: incomingCall.callerName,
          onClick: () => answerRef.current(),
        })
      }
    } else {
      tone.stop()
      title.stop()
      notification.current?.close()
      notification.current = null
    }

    return () => {
      tone.stop()
      title.stop()
      notification.current?.close()
      notification.current = null
    }
  }, [incomingCall, activeCall])

  // Browsers refuse to play audio until the page has had a user gesture. Prime the audio
  // context on the first click or keypress so the ring is actually audible later.
  useEffect(() => {
    const tone = ringtone.current
    const prime = () => void tone.prime()

    window.addEventListener('pointerdown', prime, { once: true })
    window.addEventListener('keydown', prime, { once: true })
    return () => {
      window.removeEventListener('pointerdown', prime)
      window.removeEventListener('keydown', prime)
    }
  }, [])

  // Release the audio device on unmount, so signing out cannot leave a ringing tab behind.
  useEffect(() => {
    const tone = ringtone.current
    const title = flasher.current
    return () => {
      tone.dispose()
      title.stop()
    }
  }, [])

  useHubEvent<[string, string, string, string | null, number]>(
    connection,
    'IncomingCall',
    (threadId, callerId, callerName, callerAvatarUrl, ringSeconds) => {
      // Ignore a second ring while already in a call rather than stacking prompts.
      setIncomingCall((current) => current ?? {
        threadId, callerId, callerName, callerAvatarUrl,
        ringSeconds: ringSeconds || DEFAULT_RING_SECONDS,
      })
    },
  )

  /**
   * Stop ringing for a call nobody picked up.
   *
   * A safety net rather than the main mechanism: the caller gives up first and its
   * EndCall already clears this prompt. This covers the case where the caller's tab was
   * closed or frozen mid-ring, which would otherwise leave a phone ringing at an empty
   * desk indefinitely. A second of slack keeps it from firing before the caller's own.
   */
  useEffect(() => {
    if (!incomingCall || activeCall) return
    const timer = window.setTimeout(
      () => setIncomingCall((current) => (current?.threadId === incomingCall.threadId ? null : current)),
      (incomingCall.ringSeconds + 1) * 1000,
    )
    return () => window.clearTimeout(timer)
  }, [incomingCall, activeCall])

  useHubEvent<[string]>(connection, 'CallEnded', (threadId) => {
    setIncomingCall((current) => (current?.threadId === threadId ? null : current))
  })

  // The chat page may not be mounted; keep a counter it can watch when it is.
  useHubEvent<[string, ChatMessage]>(connection, 'ThreadBumped', () => {
    setMessageSignal((n) => n + 1)
  })

  const startCall = useCallback(
    async (threadId: string, peerName: string, peerAvatarUrl?: string | null) => {
      if (!connection) throw new Error('Not connected to the messaging service.')
      // The hub answers with how long to ring, so the caller's countdown and the
      // callee's come from one place.
      const ringSeconds = await connection.invoke<number>('CallUser', threadId)
      setActiveCall({
        threadId, role: 'caller', peerName, peerAvatarUrl,
        ringSeconds: ringSeconds || DEFAULT_RING_SECONDS,
      })
    },
    [connection],
  )

  const answer = useCallback(() => {
    setIncomingCall((call) => {
      if (call) {
        setActiveCall({
          threadId: call.threadId,
          role: 'callee',
          peerName: call.callerName,
          peerAvatarUrl: call.callerAvatarUrl,
          ringSeconds: call.ringSeconds,
        })
      }
      return null
    })
  }, [])

  // The notification's click handler is built before `answer` exists, so it goes through
  // a ref rather than capturing a stale closure. Written in an effect, never during render.
  useEffect(() => {
    answerRef.current = answer
  }, [answer])

  const decline = useCallback(() => {
    setIncomingCall((call) => {
      if (call && connection) {
        // Reported from this side because only the callee knows it was turned down
        // rather than simply unanswered; the hub still files it against the caller.
        void connection.invoke('MissedCall', call.threadId, 'declined').catch(() => undefined)
        void connection.invoke('EndCall', call.threadId).catch(() => undefined)
      }
      return null
    })
  }, [connection])

  // A dropped connection while a call is pending would leave the prompt stuck.
  useEffect(() => {
    if (status === 'failed') {
      setIncomingCall(null)
      if (activeCall) toast.error('The connection dropped and the call ended.')
    }
    // activeCall is intentionally not a dependency: this should fire on status change only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  const value = useMemo<RealtimeValue>(
    () => ({ connection, status, startCall, activeCall, incomingCall, messageSignal }),
    [connection, status, startCall, activeCall, incomingCall, messageSignal],
  )

  return (
    <RealtimeContext.Provider value={value}>
      {children}

      {incomingCall && !activeCall && (
        <IncomingCallPrompt call={incomingCall} onAnswer={answer} onDecline={decline} />
      )}

      {activeCall && connection && (
        <CallOverlay
          connection={connection}
          threadId={activeCall.threadId}
          role={activeCall.role}
          peerName={activeCall.peerName}
          peerAvatarUrl={activeCall.peerAvatarUrl}
          ringSeconds={activeCall.ringSeconds}
          onClose={() => setActiveCall(null)}
        />
      )}
    </RealtimeContext.Provider>
  )
}

/** Route layout element: puts every authenticated route inside the provider. */
export function RealtimeLayout() {
  return (
    <RealtimeProvider>
      <Outlet />
    </RealtimeProvider>
  )
}
