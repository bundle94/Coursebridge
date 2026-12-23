/**
 * Shared WebRTC plumbing. Both the 1:1 call and the group classroom use the same
 * peer-connection setup; only the signalling transport around it differs.
 */

export const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    // A TURN server is required for peers behind symmetric NAT. Supply one in production:
    // { urls: 'turn:turn.example.com:3478', username: '...', credential: '...' },
  ],
  iceCandidatePoolSize: 4,
}

export type SignalPayload =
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

export function createPeerConnection(localStream: MediaStream | null, handlers: PeerHandlers) {
  const pc = new RTCPeerConnection(RTC_CONFIG)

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
