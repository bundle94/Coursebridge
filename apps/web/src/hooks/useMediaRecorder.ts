import { useCallback, useRef, useState } from 'react'

/** Microphone capture for chat voice notes, producing a webm/opus blob. */
export function useVoiceRecorder() {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const resolveRef = useRef<((result: { blob: Blob; seconds: number } | null) => void) | null>(null)

  const cleanup = useCallback(() => {
    if (timerRef.current) window.clearInterval(timerRef.current)
    timerRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    recorderRef.current = null
    setRecording(false)
  }, [])

  const start = useCallback(async () => {
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      chunksRef.current = []

      const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm' })
      recorderRef.current = recorder

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' })
        resolveRef.current?.({ blob, seconds })
        resolveRef.current = null
        cleanup()
      }

      recorder.start()
      setRecording(true)
      setSeconds(0)
      timerRef.current = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    } catch {
      setError('Microphone access was declined.')
      cleanup()
    }
  }, [cleanup, seconds])

  /** Resolves with the recorded clip, or null when the recording was discarded. */
  const stop = useCallback(
    () =>
      new Promise<{ blob: Blob; seconds: number } | null>((resolve) => {
        if (!recorderRef.current || recorderRef.current.state === 'inactive') {
          resolve(null)
          cleanup()
          return
        }
        resolveRef.current = resolve
        recorderRef.current.stop()
      }),
    [cleanup],
  )

  const cancel = useCallback(() => {
    resolveRef.current = null
    if (recorderRef.current?.state !== 'inactive') recorderRef.current?.stop()
    cleanup()
    setSeconds(0)
  }, [cleanup])

  return { recording, seconds, error, start, stop, cancel }
}
