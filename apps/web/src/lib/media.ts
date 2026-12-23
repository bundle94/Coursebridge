import { API_BASE } from '../api/client'

/**
 * Uploads are stored as paths relative to the API, so they need its origin in front;
 * anything already absolute is left alone.
 */
export const resolveMedia = (url: string) => (url.startsWith('http') ? url : `${API_BASE}${url}`)
