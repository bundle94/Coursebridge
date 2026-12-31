import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, Lock, Mic, MicOff, MonitorUp, PhoneOff, Send, Users, Video as VideoIcon, VideoOff,
} from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Avatar } from '../components/ui/Avatar'
import { Badge } from '../components/ui/Badge'
import { liveApi } from '../api/endpoints'
import { useHubConnection, useHubEvent } from '../hooks/useHubConnection'
import {
  createPeerConnection, decodeSignal, encodeSignal, getLocalMedia, getRtcConfig, stopStream,
} from '../lib/webrtc'
import { toApiError } from '../api/client'
import { toast } from '../store/toast'
import { useAuth } from '../store/auth'
import { cn } from '../lib/cn'
import type { LiveClass, Participant } from '../lib/types'

interface RoomMember {
  connectionId: string
  userId: string
  fullName: string
  avatarUrl?: string | null
  isHost: boolean
}

interface RemotePeer extends RoomMember {
  stream: MediaStream | null
  micOn: boolean
  cameraOn: boolean
}

interface RoomMessage {
  userId: string
  fullName: string
  avatarUrl?: string | null
  body: string
  sentAt: string
}

/**
 * Group classroom. Signalling runs over the live-class hub and the media itself is a
 * full WebRTC mesh: every participant holds one peer connection per other participant.
 * That is fine for a seminar-sized room; a large class would need an SFU in front.
 */
export function LiveRoomPage() {
  const { classId } = useParams<{ classId: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()

  const [liveClass, setLiveClass] = useState<LiveClass | null>(null)
  // Nothing about the room - not even the camera - happens before the server confirms
  // this user may attend. Knowing the URL is not permission.
  const [access, setAccess] = useState<'checking' | 'allowed' | 'denied'>('checking')
  const [denialMessage, setDenialMessage] = useState<string | null>(null)
  const [lobby, setLobby] = useState<Participant[]>([])
  const [joined, setJoined] = useState(false)
  const [joining, setJoining] = useState(false)
  const [peers, setPeers] = useState<Record<string, RemotePeer>>({})
  const [micOn, setMicOn] = useState(true)
  const [cameraOn, setCameraOn] = useState(true)
  const [sharing, setSharing] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [roomMessages, setRoomMessages] = useState<RoomMessage[]>([])
  const [draft, setDraft] = useState('')
  const [mediaError, setMediaError] = useState<string | null>(null)

  const localVideoRef = useRef<HTMLVideoElement>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const peerConnections = useRef<Map<string, RTCPeerConnection>>(new Map())
  const pendingIce = useRef<Map<string, RTCIceCandidateInit[]>>(new Map())

  const { connection, status } = useHubConnection('/hubs/live-class')
  const isHost = liveClass?.hostId === user?.id

  // ---- lobby data ----

  useEffect(() => {
    if (!classId) return
    setAccess('checking')

    void liveApi
      .get(classId)
      .then((data) => {
        setLiveClass(data)
        setAccess('allowed')
      })
      .catch((err) => {
        setDenialMessage(toApiError(err).message)
        setAccess('denied')
      })
  }, [classId])

  useEffect(() => {
    if (!classId || joined || access !== 'allowed') return
    const poll = () => void liveApi.lobby(classId).then(setLobby).catch(() => undefined)
    poll()
    const timer = setInterval(poll, 5000)
    return () => clearInterval(timer)
  }, [classId, joined, access])

  // Preview the camera while still in the lobby - but only once the server has said
  // this user may be here. An unauthorised visitor's camera must never switch on.
  useEffect(() => {
    if (joined || access !== 'allowed') return
    let cancelled = false

    void getLocalMedia(true, true)
      .then((stream) => {
        if (cancelled) {
          stopStream(stream)
          return
        }
        localStreamRef.current = stream
        if (localVideoRef.current) localVideoRef.current.srcObject = stream
      })
      .catch(() => !cancelled && setMediaError('Camera or microphone access was declined.'))

    return () => {
      cancelled = true
    }
  }, [joined, access])

  // ---- mesh plumbing ----

  /**
   * ICE servers, fetched once when the room opens. attachPeer is synchronous and runs
   * the moment somebody joins, so the answer is kept here rather than awaited there;
   * createPeerConnection falls back to STUN if a peer somehow beats the request.
   */
  const rtcConfigRef = useRef<RTCConfiguration | undefined>(undefined)
  useEffect(() => {
    let active = true
    void getRtcConfig().then((config) => {
      if (active) rtcConfigRef.current = config
    })
    return () => {
      active = false
    }
  }, [])

  const attachPeer = useCallback(
    (member: RoomMember, initiate: boolean) => {
      if (!connection) return

      const pc = createPeerConnection(localStreamRef.current, {
        onIceCandidate: (candidate) => {
          void connection
            .invoke('SendSignal', classId, member.connectionId, encodeSignal({ type: 'ice', candidate }))
            .catch(() => undefined)
        },
        onTrack: (stream) => {
          // Keep whatever mic/camera state we already know about; only the stream is new.
          setPeers((prev) => {
            const existing = prev[member.connectionId]
            return {
              ...prev,
              [member.connectionId]: {
                ...member,
                micOn: existing?.micOn ?? true,
                cameraOn: existing?.cameraOn ?? true,
                stream,
              },
            }
          })
        },
        onStateChange: (state) => {
          if (state === 'failed' || state === 'closed') {
            peerConnections.current.delete(member.connectionId)
          }
        },
      }, rtcConfigRef.current)

      peerConnections.current.set(member.connectionId, pc)
      setPeers((prev) => ({
        ...prev,
        [member.connectionId]: { ...member, stream: null, micOn: true, cameraOn: true },
      }))

      if (initiate) {
        void (async () => {
          const offer = await pc.createOffer()
          await pc.setLocalDescription(offer)
          await connection.invoke(
            'SendSignal',
            classId,
            member.connectionId,
            encodeSignal({ type: 'offer', sdp: offer }),
          )
        })()
      }

      return pc
    },
    [connection, classId],
  )

  const join = async () => {
    if (!connection || !classId) return
    setJoining(true)

    try {
      if (!localStreamRef.current) {
        const stream = await getLocalMedia(true, true)
        localStreamRef.current = stream
        if (localVideoRef.current) localVideoRef.current.srcObject = stream
      }

      const existing = await connection.invoke<RoomMember[]>('JoinRoom', classId)
      setJoined(true)

      // The joiner dials everyone already present; they answer.
      existing.forEach((member) => attachPeer(member, true))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not join the room.')
    } finally {
      setJoining(false)
    }
  }

  const leave = useCallback(() => {
    if (connection && classId) void connection.invoke('LeaveRoom', classId).catch(() => undefined)
    peerConnections.current.forEach((pc) => pc.close())
    peerConnections.current.clear()
    stopStream(localStreamRef.current)
    localStreamRef.current = null
    setPeers({})
    setJoined(false)
    navigate('/app/live')
  }, [connection, classId, navigate])

  useEffect(
    () => () => {
      peerConnections.current.forEach((pc) => pc.close())
      peerConnections.current.clear()
      stopStream(localStreamRef.current)
    },
    [],
  )

  useHubEvent<[RoomMember]>(connection, 'PeerJoined', (member) => {
    // The existing participant waits for the newcomer's offer.
    attachPeer(member, false)
  })

  useHubEvent<[string, string]>(connection, 'PeerLeft', (connectionId) => {
    peerConnections.current.get(connectionId)?.close()
    peerConnections.current.delete(connectionId)
    setPeers((prev) => {
      const next = { ...prev }
      delete next[connectionId]
      return next
    })
  })

  useHubEvent<[{ fromConnectionId: string; fromUserId: string; fullName: string; avatarUrl?: string | null; payload: string }]>(
    connection,
    'SignalReceived',
    (signal) => {
      const pc =
        peerConnections.current.get(signal.fromConnectionId) ??
        attachPeer(
          {
            connectionId: signal.fromConnectionId,
            userId: signal.fromUserId,
            fullName: signal.fullName,
            avatarUrl: signal.avatarUrl,
            isHost: false,
          },
          false,
        )

      if (!pc || !connection) return
      const decoded = decodeSignal(signal.payload)
      if (!decoded) return

      void (async () => {
        if (decoded.type === 'offer') {
          await pc.setRemoteDescription(decoded.sdp)
          for (const candidate of pendingIce.current.get(signal.fromConnectionId) ?? []) {
            await pc.addIceCandidate(candidate).catch(() => undefined)
          }
          pendingIce.current.delete(signal.fromConnectionId)

          const answer = await pc.createAnswer()
          await pc.setLocalDescription(answer)
          await connection.invoke(
            'SendSignal',
            classId,
            signal.fromConnectionId,
            encodeSignal({ type: 'answer', sdp: answer }),
          )
        } else if (decoded.type === 'answer') {
          await pc.setRemoteDescription(decoded.sdp)
          for (const candidate of pendingIce.current.get(signal.fromConnectionId) ?? []) {
            await pc.addIceCandidate(candidate).catch(() => undefined)
          }
          pendingIce.current.delete(signal.fromConnectionId)
        } else if (decoded.type === 'ice') {
          if (pc.remoteDescription) {
            await pc.addIceCandidate(decoded.candidate).catch(() => undefined)
          } else {
            const queue = pendingIce.current.get(signal.fromConnectionId) ?? []
            queue.push(decoded.candidate)
            pendingIce.current.set(signal.fromConnectionId, queue)
          }
        }
      })()
    },
  )

  useHubEvent<[string, string, boolean, boolean, boolean]>(
    connection,
    'PeerMediaChanged',
    (connectionId, _userId, peerMic, peerCamera) => {
      setPeers((prev) =>
        prev[connectionId]
          ? { ...prev, [connectionId]: { ...prev[connectionId], micOn: peerMic, cameraOn: peerCamera } }
          : prev,
      )
    },
  )

  useHubEvent<[RoomMessage]>(connection, 'RoomMessage', (message) => {
    setRoomMessages((prev) => [...prev, message])
    if (!chatOpen) setChatOpen(true)
  })

  // ---- controls ----

  const broadcastMedia = (nextMic: boolean, nextCamera: boolean, nextSharing = sharing) => {
    if (connection && classId) {
      void connection.invoke('UpdateMediaState', classId, nextMic, nextCamera, nextSharing).catch(() => undefined)
    }
  }

  const toggleMic = () => {
    const track = localStreamRef.current?.getAudioTracks()[0]
    if (!track) return
    track.enabled = !track.enabled
    setMicOn(track.enabled)
    broadcastMedia(track.enabled, cameraOn)
  }

  const toggleCamera = () => {
    const track = localStreamRef.current?.getVideoTracks()[0]
    if (!track) return
    track.enabled = !track.enabled
    setCameraOn(track.enabled)
    broadcastMedia(micOn, track.enabled)
  }

  /** Replaces the outgoing video track on every peer connection, so no renegotiation is needed. */
  const toggleScreenShare = async () => {
    try {
      if (sharing) {
        const camera = await getLocalMedia(true, false)
        const cameraTrack = camera.getVideoTracks()[0]
        peerConnections.current.forEach((pc) => {
          pc.getSenders().find((s) => s.track?.kind === 'video')?.replaceTrack(cameraTrack)
        })

        const audio = localStreamRef.current?.getAudioTracks() ?? []
        const combined = new MediaStream([cameraTrack, ...audio])
        localStreamRef.current = combined
        if (localVideoRef.current) localVideoRef.current.srcObject = combined
        setSharing(false)
        broadcastMedia(micOn, cameraOn, false)
        return
      }

      const display = await navigator.mediaDevices.getDisplayMedia({ video: true })
      const screenTrack = display.getVideoTracks()[0]
      screenTrack.onended = () => void toggleScreenShare()

      peerConnections.current.forEach((pc) => {
        pc.getSenders().find((s) => s.track?.kind === 'video')?.replaceTrack(screenTrack)
      })

      const audio = localStreamRef.current?.getAudioTracks() ?? []
      const combined = new MediaStream([screenTrack, ...audio])
      localStreamRef.current = combined
      if (localVideoRef.current) localVideoRef.current.srcObject = combined
      setSharing(true)
      broadcastMedia(micOn, cameraOn, true)
    } catch {
      // The user dismissed the picker.
    }
  }

  const sendRoomMessage = () => {
    const body = draft.trim()
    if (!body || !connection || !classId) return
    void connection.invoke('SendRoomMessage', classId, body).catch(() => undefined)
    setDraft('')
  }

  // ---- access gates, before anything else renders ----

  if (access === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stage-900">
        <div className="flex items-center gap-3 text-white/70">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
          <span className="text-[14px]">Checking your access…</span>
        </div>
      </div>
    )
  }

  if (access === 'denied') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stage-900 px-6">
        <div className="w-full max-w-md text-center">
          <span className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-white">
            <Lock className="h-5 w-5" />
          </span>
          <h1 className="font-display text-[24px] font-semibold tracking-tight text-white">
            This room is not open to you
          </h1>
          <p className="mx-auto mt-3 max-w-sm text-[15px] leading-relaxed text-white/60">
            {denialMessage ?? 'You cannot join this class.'}
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-2">
            <Button variant="secondary" onClick={() => navigate('/app/live')}>
              Back to classes
            </Button>
            <Button onClick={() => navigate('/app/browse')}>Browse courses</Button>
          </div>
        </div>
      </div>
    )
  }

  // ---- lobby view ----

  if (!joined) {
    return (
      <div className="min-h-screen bg-stage-900 text-white">
        <header className="flex h-16 items-center px-5">
          <button
            onClick={() => navigate('/app/live')}
            className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13.5px] font-medium text-white/70 transition hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to classes
          </button>
        </header>

        <div className="mx-auto grid max-w-5xl gap-8 px-5 pb-16 lg:grid-cols-[1.3fr_1fr] lg:items-center">
          {/* Camera preview */}
          <div className="overflow-hidden rounded-3xl border border-white/10 bg-stage-800">
            <div className="relative aspect-video">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              {mediaError && (
                <div className="absolute inset-0 flex items-center justify-center bg-stage-800 px-6 text-center">
                  <div>
                    <VideoOff className="mx-auto h-7 w-7 text-white/40" />
                    <p className="mt-3 text-sm text-white/70">{mediaError}</p>
                  </div>
                </div>
              )}

              <div className="absolute inset-x-0 bottom-0 flex justify-center gap-2 bg-gradient-to-t from-stage-900/90 to-transparent p-4">
                <button
                  onClick={toggleMic}
                  aria-label={micOn ? 'Mute' : 'Unmute'}
                  className={cn(
                    'flex h-10 w-10 items-center justify-center rounded-xl transition',
                    micOn ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-white text-stage-900',
                  )}
                >
                  {micOn ? <Mic className="h-[18px] w-[18px]" /> : <MicOff className="h-[18px] w-[18px]" />}
                </button>
                <button
                  onClick={toggleCamera}
                  aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'}
                  className={cn(
                    'flex h-10 w-10 items-center justify-center rounded-xl transition',
                    cameraOn ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-white text-stage-900',
                  )}
                >
                  {cameraOn ? <VideoIcon className="h-[18px] w-[18px]" /> : <VideoOff className="h-[18px] w-[18px]" />}
                </button>
              </div>
            </div>
          </div>

          {/* Join panel */}
          <div>
            {liveClass && (
              <>
                <Badge tone={liveClass.status === 'Live' ? 'success' : 'teal'}>
                  {liveClass.status === 'Live' ? 'Live now' : 'Starting soon'}
                </Badge>
                <h1 className="mt-4 font-display text-[28px] font-semibold leading-tight tracking-tight">
                  {liveClass.title}
                </h1>
                <p className="mt-2 text-[15px] text-white/60">
                  {liveClass.courseTitle} · hosted by {liveClass.hostName}
                </p>
              </>
            )}

            {/* Who is already here - the avatar bubbles */}
            <div className="mt-7">
              {lobby.length === 0 ? (
                <p className="text-[14px] text-white/50">
                  {isHost ? 'Nobody has joined yet. You can open the room.' : 'No one is in the room yet.'}
                </p>
              ) : (
                <div className="flex items-center gap-3">
                  <div className="flex -space-x-2.5">
                    {lobby.slice(0, 6).map((participant) => (
                      <span key={participant.userId} className="relative">
                        <Avatar
                          name={participant.fullName}
                          src={participant.avatarUrl}
                          size="md"
                          className="ring-2 ring-stage-900"
                        />
                      </span>
                    ))}
                    {lobby.length > 6 && (
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-[12px] font-semibold text-white ring-2 ring-stage-900">
                        +{lobby.length - 6}
                      </span>
                    )}
                  </div>
                  <div className="text-[14px] text-white/70">
                    {lobby.length <= 2 ? (
                      <span>{lobby.map((p) => p.fullName.split(' ')[0]).join(' and ')} already joined</span>
                    ) : (
                      <span>
                        {lobby[0].fullName.split(' ')[0]}, {lobby[1].fullName.split(' ')[0]} and{' '}
                        {lobby.length - 2} others joined
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            <Button
              size="lg"
              variant="accent"
              className="mt-8 w-full sm:w-auto"
              loading={joining}
              disabled={status !== 'connected'}
              onClick={join}
            >
              {isHost ? 'Start the class' : 'Join now'}
            </Button>

            {status !== 'connected' && (
              <p className="mt-3 text-[13px] text-white/50">
                {status === 'failed' ? 'Cannot reach the classroom service.' : 'Connecting…'}
              </p>
            )}
          </div>
        </div>
      </div>
    )
  }

  // ---- in-room view ----

  const tiles = Object.values(peers)
  const columns = tiles.length === 0 ? 1 : tiles.length <= 1 ? 2 : tiles.length <= 3 ? 2 : 3

  return (
    <div className="flex h-screen flex-col bg-stage-900 text-white">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-white/10 px-4">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold">{liveClass?.title}</p>
          <p className="truncate text-[12px] text-white/50">{liveClass?.courseTitle}</p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[12.5px]">
          <Users className="h-3.5 w-3.5" />
          {tiles.length + 1}
        </span>

        <button
          onClick={() => setChatOpen((v) => !v)}
          className={cn(
            'rounded-lg px-3 py-1.5 text-[13px] font-medium transition',
            chatOpen ? 'bg-white text-stage-900' : 'bg-white/10 hover:bg-white/20',
          )}
        >
          Chat {roomMessages.length > 0 && `(${roomMessages.length})`}
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Tiles */}
        <div className="min-w-0 flex-1 overflow-y-auto p-3 scrollbar-slim">
          <div
            className="grid gap-3"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          >
            <VideoTile
              name={`${user?.fullName ?? 'You'} (you)`}
              avatarUrl={user?.avatarUrl}
              videoRef={localVideoRef}
              muted
              micOn={micOn}
              cameraOn={cameraOn}
              isSelf
            />
            {tiles.map((peer) => (
              <VideoTile
                key={peer.connectionId}
                name={peer.fullName}
                avatarUrl={peer.avatarUrl}
                stream={peer.stream}
                micOn={peer.micOn}
                cameraOn={peer.cameraOn}
                isHost={peer.isHost}
              />
            ))}
          </div>

          {tiles.length === 0 && (
            <p className="mt-6 text-center text-[13.5px] text-white/50">
              Waiting for others to join. Share the class from the course page.
            </p>
          )}
        </div>

        {/* Side chat */}
        {chatOpen && (
          <aside className="flex w-80 shrink-0 flex-col border-l border-white/10">
            <div className="flex-1 space-y-3 overflow-y-auto p-4 scrollbar-slim">
              {roomMessages.length === 0 ? (
                <p className="text-[13px] text-white/40">No messages yet.</p>
              ) : (
                roomMessages.map((message, index) => (
                  <div key={index} className="flex gap-2.5">
                    <Avatar name={message.fullName} src={message.avatarUrl} size="xs" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-semibold text-white/70">{message.fullName}</p>
                      <p className="break-words text-[13.5px] leading-relaxed text-white/90">
                        {message.body}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex items-center gap-2 border-t border-white/10 p-3">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && sendRoomMessage()}
                placeholder="Message the room"
                aria-label="Message the room"
                className="h-9 flex-1 rounded-lg border border-white/15 bg-white/5 px-3 text-[13.5px]
                           text-white placeholder:text-white/40 focus:border-teal-400 focus:outline-none"
              />
              <button
                onClick={sendRoomMessage}
                aria-label="Send"
                className="rounded-lg bg-white/10 p-2 transition hover:bg-white/20"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* Control bar */}
      <footer className="flex shrink-0 items-center justify-center gap-2.5 border-t border-white/10 py-4">
        <RoomControl active={micOn} onClick={toggleMic} label={micOn ? 'Mute' : 'Unmute'}>
          {micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
        </RoomControl>

        <RoomControl active={cameraOn} onClick={toggleCamera} label={cameraOn ? 'Camera off' : 'Camera on'}>
          {cameraOn ? <VideoIcon className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
        </RoomControl>

        <RoomControl
          active={!sharing}
          onClick={() => void toggleScreenShare()}
          label={sharing ? 'Stop sharing' : 'Share your screen'}
        >
          <MonitorUp className="h-5 w-5" />
        </RoomControl>

        <button
          onClick={leave}
          aria-label="Leave the class"
          className="ml-2 flex h-12 w-16 items-center justify-center rounded-2xl bg-amber-600 text-white transition hover:bg-amber-700 active:scale-95"
        >
          <PhoneOff className="h-5 w-5" />
        </button>
      </footer>
    </div>
  )
}

function VideoTile({
  name,
  avatarUrl,
  stream,
  videoRef,
  muted,
  micOn,
  cameraOn,
  isSelf,
  isHost,
}: {
  name: string
  avatarUrl?: string | null
  stream?: MediaStream | null
  videoRef?: React.RefObject<HTMLVideoElement | null>
  muted?: boolean
  micOn: boolean
  cameraOn: boolean
  isSelf?: boolean
  isHost?: boolean
}) {
  const internalRef = useRef<HTMLVideoElement>(null)
  const ref = videoRef ?? internalRef

  useEffect(() => {
    if (!videoRef && internalRef.current && stream) internalRef.current.srcObject = stream
  }, [stream, videoRef])

  const showVideo = cameraOn && (isSelf || !!stream)

  return (
    <div className="relative aspect-video overflow-hidden rounded-2xl border border-white/10 bg-stage-800">
      <video
        ref={ref}
        autoPlay
        playsInline
        muted={muted}
        className={cn('h-full w-full object-cover', !showVideo && 'invisible')}
      />

      {!showVideo && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Avatar name={name} src={avatarUrl} size="lg" />
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-stage-900/90 to-transparent px-3 py-2">
        <span className="truncate text-[12.5px] font-medium text-white">{name}</span>
        {isHost && (
          <span className="rounded bg-amber-500 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-white">
            Host
          </span>
        )}
        {!micOn && <MicOff className="ml-auto h-3.5 w-3.5 shrink-0 text-amber-400" />}
      </div>
    </div>
  )
}

function RoomControl({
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
      className={cn(
        'flex h-12 w-12 items-center justify-center rounded-2xl transition active:scale-95',
        active ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-white text-stage-900 hover:bg-white/90',
      )}
    >
      {children}
    </button>
  )
}
