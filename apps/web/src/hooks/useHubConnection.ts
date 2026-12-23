import { useEffect, useRef, useState } from 'react'
import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr'
import { API_BASE, getAccessToken, refreshAccessToken } from '../api/client'

export type HubStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'failed'

/**
 * Opens a SignalR connection to one hub and keeps it alive for the component's lifetime.
 * The access token is supplied through a factory so reconnects pick up a refreshed token
 * rather than replaying an expired one.
 */
export function useHubConnection(hubPath: string, enabled = true) {
  const [connection, setConnection] = useState<HubConnection | null>(null)
  const [status, setStatus] = useState<HubStatus>('idle')
  const connectionRef = useRef<HubConnection | null>(null)

  useEffect(() => {
    if (!enabled) return

    const hub = new HubConnectionBuilder()
      .withUrl(`${API_BASE}${hubPath}`, {
        accessTokenFactory: async () => getAccessToken() ?? (await refreshAccessToken()) ?? '',
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 20000])
      .configureLogging(LogLevel.Warning)
      .build()

    connectionRef.current = hub
    hub.onreconnecting(() => setStatus('reconnecting'))
    hub.onreconnected(() => setStatus('connected'))
    hub.onclose(() => setStatus('failed'))

    let cancelled = false
    setStatus('connecting')

    hub
      .start()
      .then(() => {
        if (cancelled) return
        setStatus('connected')
        setConnection(hub)
      })
      .catch(() => {
        if (!cancelled) setStatus('failed')
      })

    return () => {
      cancelled = true
      setConnection(null)
      if (hub.state !== HubConnectionState.Disconnected) void hub.stop()
    }
  }, [hubPath, enabled])

  return { connection, status, connectionRef }
}

/** Subscribes to a hub event for as long as the handler and connection are alive. */
export function useHubEvent<TArgs extends unknown[]>(
  connection: HubConnection | null,
  event: string,
  handler: (...args: TArgs) => void,
) {
  const handlerRef = useRef(handler)
  useEffect(() => {
    handlerRef.current = handler
  })

  useEffect(() => {
    if (!connection) return
    const listener = (...args: unknown[]) => handlerRef.current(...(args as TArgs))
    connection.on(event, listener)
    return () => connection.off(event, listener)
  }, [connection, event])
}
