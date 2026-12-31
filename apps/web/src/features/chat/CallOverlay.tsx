import { useEffect, useRef, useState } from 'react'
import type { HubConnection } from '@microsoft/signalr'
import { Mic, MicOff, PhoneOff, Video as VideoIcon, VideoOff } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { useHubEvent } from '../../hooks/useHubConnection'
import {
  createPeerConnection, decodeSignal, encodeSignal, getLocalMedia, getRtcConfig, stopStream,
} from '../../lib/webrtc'
import { clock } from '../../lib/format'
import { cn } from '../../lib/cn'

export type CallRole = 'caller' | 'callee'

/**
 * One-to-one WebRTC call over the chat hub.
 *
 * The offer is not created when the caller presses the button - it waits for the callee
 * to say it is listening. The two overlays do not mount together: the caller's appears
 * immediately, the callee's only once they accept, and anything signalled in between
 * reaches a client with no handler and is silently dropped.
 *
 * ICE candidates are relayed both ways through SendSignal, and buffered on either side
 * until there is a remote description to attach them to.
 */
export function CallOverlay({
  connection,
  threadId,
  peerName,
  peerAvatarUrl,
  role,
  ringSeconds,
  onClose,
}: {
  connection: HubConnection
  threadId: string
  peerName: string
  peerAvatarUrl?: string | null
  role: CallRole
  /** How long to ring before giving up. Set by the platform, same for both ends. */
  ringSeconds: number
  onClose: () => void
}) {
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const remoteVideoRef = useRef<HTMLVideoElement>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const pendingIce = useRef<RTCIceCandidateInit[]>([])
  // The two ends of the handshake race, so each half is remembered rather than assumed:
  // `peerReady` may arrive before local media has finished starting, and the peer
  // connection may exist before the callee has accepted.
  const peerReadyRef = useRef(false)
  const offerSentRef = useRef(false)

  const [status, setStatus] = useState<'preparing' | 'ringing' | 'connected' | 'unanswered' | 'ended'>('preparing')
  const [micOn, setMicOn] = useState(true)
  const [cameraOn, setCameraOn] = useState(true)
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [remoteActive, setRemoteActive] = useState(false)

  /**
   * Gives up on a call nobody picks up.
   *
   * Only the caller counts: it is the one that knows when ringing began, and its
   * EndCall tells the other end, so a single timer settles both. Cancelled the moment
   * the connection comes up, and never started once it has.
   */
  useEffect(() => {
    if (role !== 'caller') return
    if (status !== 'preparing' && status !== 'ringing') return

    const timer = window.setTimeout(() => {
      setStatus('unanswered')
      void connection.invoke('MissedCall', threadId, 'noanswer').catch(() => undefined)
      void connection.invoke('EndCall', threadId).catch(() => undefined)
      // Left on screen briefly: closing the instant it gives up looks like a crash.
      window.setTimeout(onClose, 1600)
    }, ringSeconds * 1000)

    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, status, ringSeconds, threadId])

  // Call timer, started once the peer connection reports connected.
  useEffect(() => {
    if (status !== 'connected') return
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000)
    return () => clearInterval(timer)
  }, [status])

  /**
   * Creates and sends the offer, once. Guarded because 'ready' can arrive more than
   * once - a callee who reconnects mid-handshake re-announces itself - and a second
   * offer on a connection that has already negotiated would tear down the first.
   */
  const sendOffer = async (pc: RTCPeerConnection) => {
    if (offerSentRef.current) return
    offerSentRef.current = true

    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    await connection.invoke('SendSignal', threadId, encodeSignal({ type: 'offer', sdp: offer }))
  }

  useEffect(() => {
    let cancelled = false

    const setup = async () => {
      try {
        const stream = await getLocalMedia(true, true)
        if (cancelled) {
          stopStream(stream)
          return
        }

        localStreamRef.current = stream
        if (localVideoRef.current) localVideoRef.current.srcObject = stream

        // Asked for before the connection is built: ICE servers cannot be added once
        // it exists, so arriving late would mean a call with no relay available.
        const rtcConfig = await getRtcConfig()
        if (cancelled) {
          stopStream(stream)
          return
        }

        const pc = createPeerConnection(stream, {
          onIceCandidate: (candidate) => {
            void connection.invoke('SendSignal', threadId, encodeSignal({ type: 'ice', candidate }))
          },
          onTrack: (remote) => {
            if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remote
            setRemoteActive(true)
          },
          onStateChange: (state) => {
            if (state === 'connected') setStatus('connected')
            if (state === 'failed' || state === 'closed') setStatus('ended')
          },
        }, rtcConfig)
        pcRef.current = pc

        setStatus('ringing')

        if (role === 'caller') {
          // Only if the callee already announced itself while media was starting;
          // otherwise the 'ready' handler below does this.
          if (peerReadyRef.current) await sendOffer(pc)
        } else {
          // Tell the caller there is now something at this end to answer with.
          await connection.invoke('SendSignal', threadId, encodeSignal({ type: 'ready' }))
        }
      } catch {
        if (!cancelled) setError('Camera or microphone access was declined.')
      }
    }

    void setup()

    return () => {
      cancelled = true
      pcRef.current?.close()
      pcRef.current = null
      stopStream(localStreamRef.current)
      localStreamRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId, role])

  // Drain candidates that arrived before the remote description was set.
  const flushIce = async (pc: RTCPeerConnection) => {
    for (const candidate of pendingIce.current) {
      try {
        await pc.addIceCandidate(candidate)
      } catch {
        // A stale candidate is not fatal.
      }
    }
    pendingIce.current = []
  }

  useHubEvent<[string, string, string]>(connection, 'SignalReceived', (incomingThreadId, _from, raw) => {
    if (incomingThreadId !== threadId) return

    const signal = decodeSignal(raw)
    if (!signal) return

    const pc = pcRef.current

    // Recorded before the peer connection is checked for, not after. The callee can
    // answer while the caller is still waiting on a camera permission prompt, and
    // dropping this because the connection does not exist yet is the very deadlock
    // the signal was added to prevent - setup() reads the flag when it gets there.
    if (signal.type === 'ready') {
      peerReadyRef.current = true
      // Only the caller offers. A callee hearing this would be answering itself.
      if (role === 'caller' && pc) void sendOffer(pc)
      return
    }

    if (!pc) return

    void (async () => {
      if (signal.type === 'offer') {
        await pc.setRemoteDescription(signal.sdp)
        await flushIce(pc)
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        await connection.invoke('SendSignal', threadId, encodeSignal({ type: 'answer', sdp: answer }))
      } else if (signal.type === 'answer') {
        await pc.setRemoteDescription(signal.sdp)
        await flushIce(pc)
      } else if (signal.type === 'ice') {
        if (pc.remoteDescription) {
          try {
            await pc.addIceCandidate(signal.candidate)
          } catch {
            // Ignore candidates the stack rejects.
          }
        } else {
          pendingIce.current.push(signal.candidate)
        }
      }
    })()
  })

  useHubEvent<[string]>(connection, 'CallEnded', (endedThreadId) => {
    if (endedThreadId === threadId) {
      setStatus('ended')
      setTimeout(onClose, 900)
    }
  })

  const hangUp = () => {
    void connection.invoke('EndCall', threadId).catch(() => undefined)
    onClose()
  }

  const toggleMic = () => {
    const track = localStreamRef.current?.getAudioTracks()[0]
    if (!track) return
    track.enabled = !track.enabled
    setMicOn(track.enabled)
  }

  const toggleCamera = () => {
    const track = localStreamRef.current?.getVideoTracks()[0]
    if (!track) return
    track.enabled = !track.enabled
    setCameraOn(track.enabled)
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-stage-900">
      {/* Remote feed */}
      <div className="relative flex-1 overflow-hidden">
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className={cn('h-full w-full object-cover', !remoteActive && 'invisible')}
        />

        {!remoteActive && (
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className="relative">
              <span className="absolute inset-0 animate-pulse-ring rounded-full bg-teal-500/40" />
              <Avatar name={peerName} src={peerAvatarUrl} size="xl" className="relative" />
            </div>
            <p className="mt-5 font-display text-xl font-semibold text-white">{peerName}</p>
            <p className="mt-1 text-sm text-white/60">
              {error ??
                (status === 'preparing'
                  ? 'Starting your camera…'
                  : status === 'unanswered'
                    ? `${peerName} did not answer`
                    : status === 'ended'
                      ? 'Call ended'
                      : role === 'caller'
                        ? 'Ringing…'
                        : 'Connecting…')}
            </p>
          </div>
        )}

        {/* Self view */}
        <div className="absolute right-4 top-4 w-36 overflow-hidden rounded-xl border border-white/15 bg-stage-800 shadow-lift sm:w-48">
          <video ref={localVideoRef} autoPlay playsInline muted className="aspect-video w-full object-cover" />
          {!cameraOn && (
            <div className="absolute inset-0 flex items-center justify-center bg-stage-800">
              <VideoOff className="h-5 w-5 text-white/50" />
            </div>
          )}
        </div>

        {status === 'connected' && (
          <div className="absolute left-4 top-4 rounded-full bg-stage-900/70 px-3 py-1.5 backdrop-blur-sm">
            <span className="text-[13px] font-medium tabular-nums text-white">{clock(elapsed)}</span>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="flex items-center justify-center gap-3 bg-stage-900 px-6 py-6">
        <ControlButton active={micOn} onClick={toggleMic} label={micOn ? 'Mute' : 'Unmute'}>
          {micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
        </ControlButton>

        <ControlButton active={cameraOn} onClick={toggleCamera} label={cameraOn ? 'Turn camera off' : 'Turn camera on'}>
          {cameraOn ? <VideoIcon className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
        </ControlButton>

        <button
          onClick={hangUp}
          aria-label="End call"
          className="flex h-12 w-16 items-center justify-center rounded-2xl bg-amber-600 text-white transition hover:bg-amber-700 active:scale-95"
        >
          <PhoneOff className="h-5 w-5" />
        </button>
      </div>
    </div>
  )
}

function ControlButton({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean
  onClick: () => void
  label: string
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      aria-pressed={!active}
      className={cn(
        'flex h-12 w-12 items-center justify-center rounded-2xl transition active:scale-95',
        active ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-white text-stage-900 hover:bg-white/90',
      )}
    >
      {children}
    </button>
  )
}
