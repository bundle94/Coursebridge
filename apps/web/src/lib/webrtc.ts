/**
 * Shared WebRTC plumbing. Both the 1:1 call and the group classroom use the same
 * peer-connection setup; only the signalling transport around it differs.
 */

/**
 * Used until the server's list arrives, and as the fallback if it cannot be fetched.
 * STUN only: it tells a peer its own public address and nothing more, so it needs no
 * credential - but it cannot get two peers through symmetric NAT on its own.
 */
export const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
  iceCandidatePoolSize: 4,
}

/**
 * The ICE servers for this user, from the API.
 *
 * Fetched rather than hard-coded because a TURN credential relays real traffic, and one
 * compiled into the bundle is an open relay for anyone who opens the dev tools. The
 * server mints a short-lived credential per user instead.
 *
 * Cached for a few minutes: a credential has an expiry, so holding one for the life of
 * the tab would eventually hand out a dead one.
 */
let cached: { at: number; config: RTCConfiguration } | null = null
const CACHE_MS = 5 * 60 * 1000

export async function getRtcConfig(): Promise<RTCConfiguration> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.config

  try {
    const { http } = await import('../api/client')
    const { data } = await http.get<RTCIceServer[]>('/api/realtime/ice')

    // An empty or malformed answer is not worth failing a call over.
    if (!Array.isArray(data) || data.length === 0) return RTC_CONFIG

    const config: RTCConfiguration = { iceServers: data, iceCandidatePoolSize: 4 }
    cached = { at: Date.now(), config }
    return config
  } catch {
    // Offline, or the endpoint is unavailable. STUN alone still connects most peers.
    return RTC_CONFIG
  }
}

export type SignalPayload =
  /**
   * The callee saying it has a peer connection and is listening.
   *
   * Needed because the two sides do not come up together: the caller's overlay mounts
   * the moment they press call, while the callee's only exists once they accept. An
   * offer sent before that lands on a client with nothing to receive it and is lost,
   * leaving the caller ringing and the callee connecting, both for ever. The offer is
   * therefore held back until this arrives.
   */
  | { type: 'ready' }
  | { type: 'offer'; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; sdp: RTCSessionDescriptionInit }
  | { type: 'ice'; candidate: RTCIceCandidateInit }
  | { type: 'bye' }

export const encodeSignal = (payload: SignalPayload) => JSON.stringify(payload)

export const decodeSignal = (raw: string): SignalPayload | null => {
  try {
    return JSON.parse(raw) as SignalPayload
  } catch {
    return null
  }
}

export interface PeerHandlers {
  onIceCandidate: (candidate: RTCIceCandidateInit) => void
  onTrack: (stream: MediaStream) => void
  onStateChange?: (state: RTCPeerConnectionState) => void
}

export function createPeerConnection(
  localStream: MediaStream | null,
  handlers: PeerHandlers,
  config: RTCConfiguration = RTC_CONFIG,
) {
  const pc = new RTCPeerConnection(config)

  localStream?.getTracks().forEach((track) => pc.addTrack(track, localStream))

  pc.onicecandidate = (event) => {
    if (event.candidate) handlers.onIceCandidate(event.candidate.toJSON())
  }

  pc.ontrack = (event) => {
    const [stream] = event.streams
    if (stream) handlers.onTrack(stream)
  }

  pc.onconnectionstatechange = () => handlers.onStateChange?.(pc.connectionState)

  return pc
}

export async function getLocalMedia(video: boolean, audio = true) {
  return navigator.mediaDevices.getUserMedia({
    video: video ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false,
    audio: audio ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true } : false,
  })
}

export function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop())
}
