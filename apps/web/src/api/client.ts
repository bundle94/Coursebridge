import axios, { AxiosError, type AxiosRequestConfig } from 'axios'
import type { ApiError, AuthResponse } from '../lib/types'

export const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5080'

export const http = axios.create({
  baseURL: API_BASE,
  withCredentials: true, // carries the httpOnly refresh cookie

  /**
   * Repeat the key for array values - ?category=A&category=B - rather than axios's
   * default ?category[]=A. ASP.NET binds a List<string> from the repeated form and
   * ignores the bracketed one, so the default would drop every multi-select filter
   * silently rather than erroring.
   */
  paramsSerializer: {
    indexes: null,
  },
})

/**
 * The access token lives in memory only. Persistence across reloads is the refresh
 * cookie's job, which is what "remember me" actually controls.
 */
let accessToken: string | null = null
let onSessionLost: (() => void) | null = null

export const setAccessToken = (token: string | null) => {
  accessToken = token
}
export const getAccessToken = () => accessToken
export const onSessionExpired = (handler: () => void) => {
  onSessionLost = handler
}

http.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`

  /*
   * Axios sets a JSON content type for objects and arrays but not for a bare primitive -
   * it sends `true` or `42` with no type at all, and ASP.NET answers 415 because no input
   * formatter claims it. Several endpoints take a single [FromBody] bool, so the body is
   * exactly the case axios leaves untyped. Setting it here rather than at each call site
   * means the next such endpoint cannot quietly inherit the bug.
   */
  const body = config.data
  const primitive =
    body !== undefined && body !== null && typeof body !== 'object' && typeof body !== 'string'

  if (primitive && !config.headers['Content-Type']) {
    config.headers['Content-Type'] = 'application/json'
    config.data = JSON.stringify(body)
  }

  return config
})

/**
 * A single in-flight refresh shared by every caller.
 *
 * Refresh tokens are single-use and rotate on every exchange, so two concurrent refreshes
 * race: the first rotates the token and the second replays a revoked one and fails. That
 * happens easily - React StrictMode double-invokes effects in development, and any two
 * requests failing with 401 at once would do it too. Everything therefore goes through
 * this one promise.
 */
let refreshInFlight: Promise<AuthResponse | null> | null = null

const refreshSession = async (): Promise<AuthResponse | null> => {
  refreshInFlight ??= (async () => {
    try {
      const { data } = await axios.post<AuthResponse>(
        `${API_BASE}/api/auth/refresh`,
        {},
        { withCredentials: true },
      )
      setAccessToken(data.accessToken)
      return data
    } catch {
      setAccessToken(null)
      return null
    } finally {
      // Cleared in a microtask so every caller awaiting this promise observes the same
      // result before a fresh attempt can start.
      queueMicrotask(() => {
        refreshInFlight = null
      })
    }
  })()

  return refreshInFlight
}

const refreshAccessToken = async (): Promise<string | null> =>
  (await refreshSession())?.accessToken ?? null

http.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (AxiosRequestConfig & { _retried?: boolean }) | undefined
    const url = original?.url ?? ''

    const isAuthEndpoint = url.includes('/api/auth/refresh') || url.includes('/api/auth/login')

    if (error.response?.status === 401 && original && !original._retried && !isAuthEndpoint) {
      original._retried = true
      const token = await refreshAccessToken()
      if (token) return http(original)
      onSessionLost?.()
    }

    return Promise.reject(error)
  },
)

/** Pulls the server's structured error out, with a readable fallback. */
export const toApiError = (error: unknown): ApiError => {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as Partial<ApiError> | undefined
    if (data?.message) return { code: data.code ?? 'error', message: data.message }

    // ASP.NET model-validation problem details
    const problem = error.response?.data as { errors?: Record<string, string[]>; title?: string } | undefined
    if (problem?.errors) {
      const first = Object.values(problem.errors).flat()[0]
      if (first) return { code: 'validation', message: first }
    }
    if (error.response?.status === 403)
      return { code: 'forbidden', message: 'Your plan does not include this.' }
    if (!error.response)
      return { code: 'network', message: 'Cannot reach the server. Is the API running?' }

    return { code: 'error', message: problem?.title ?? error.message }
  }
  return { code: 'unknown', message: 'Something went wrong.' }
}

export { refreshAccessToken, refreshSession }
