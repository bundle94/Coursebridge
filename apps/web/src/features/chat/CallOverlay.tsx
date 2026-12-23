import { useEffect, useRef, useState } from 'react'
import type { HubConnection } from '@microsoft/signalr'
import { Mic, MicOff, PhoneOff, Video as VideoIcon, VideoOff } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { useHubEvent } from '../../hooks/useHubConnection'
import {
  createPeerConnection, decodeSignal, encodeSignal, getLocalMedia, stopStream,
} from '../../lib/webrtc'
import { clock } from '../../lib/format'
import { cn } from '../../lib/cn'

export type CallRole = 'caller' | 'callee'

/**
 * One-to-one WebRTC call over the chat hub. The caller creates the offer as soon as
 * local media is up; the callee answers on receipt. ICE candidates are relayed both
 * ways through SendSignal.
 */
export function CallOverlay({
  connection,
  threadId,
  peerName,
  peerAvatarUrl,
  role,
  onClose,
}: {
  connection: HubConnection
  threadId: string
  peerName: string
  peerAvatarUrl?: string | null
  role: CallRole
  onClose: () => void
}) {
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const remoteVideoRef = useRef<HTMLVideoElement>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const pendingIce = useRef<RTCIceCandidateInit[]>([])

  const [status, setStatus] = useState<'preparing' | 'ringing' | 'connected' | 'ended'>('preparing')
  const [micOn, setMicOn] = useState(true)
  const [cameraOn, setCameraOn] = useState(true)
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [remoteActive, setRemoteActive] = useState(false)

  // Call timer, started once the peer connection reports connected.
  useEffect(() => {
    if (status !== 'connected') return
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000)
    return () => clearInterval(timer)
  }, [status])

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
        })
        pcRef.current = pc

        if (role === 'caller') {
          setStatus('ringing')
          const offer = await pc.createOffer()
          await pc.setLocalDescription(offer)
          await connection.invoke('SendSignal', threadId, encodeSignal({ type: 'offer', sdp: offer }))
        } else {
          setStatus('ringing')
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
    const pc = pcRef.current
    if (!pc) return

    const signal = decodeSignal(raw)
    if (!signal) return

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
