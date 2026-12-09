// SSR-safe timestamp formatting.
//
// `new Date(x).toLocaleString()` (no explicit locale) renders with the runtime's
// DEFAULT locale, which differs between the Node server (SSR) and the browser
// (hydration) — e.g. server "2026/7/1 16:16:11" vs client "7/1/2026, 4:16:11 PM".
// React then reports a hydration mismatch and regenerates the subtree. Pinning a
// fixed locale makes SSR and client agree.
//
// We use the `sv-SE` locale on purpose: it yields an ISO-like, unambiguous
// "2026-07-01 16:16:11" that reads the same in every UI language, so a zh-CN and
// an en user both see the same neutral timestamp with no locale branching.

const TIMESTAMP_LOCALE = 'sv-SE'

/**
 * Format an ISO string / Date / epoch into a stable "YYYY-MM-DD HH:mm:ss"
 * timestamp that is identical on the server and the client. Returns `fallback`
 * (default "") for null/undefined/invalid input.
 */
export function formatTimestamp(
  value: string | number | Date | null | undefined,
  fallback = '',
): string {
  if (value === null || value === undefined || value === '') return fallback
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return fallback
  return date.toLocaleString(TIMESTAMP_LOCALE)
}

/**
 * Date-only variant → stable "YYYY-MM-DD". Use where a time-of-day is noise
 * (created/expiry day columns).
 */
export function formatDate(
  value: string | number | Date | null | undefined,
  fallback = '',
): string {
  if (value === null || value === undefined || value === '') return fallback
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return fallback
  return date.toLocaleDateString(TIMESTAMP_LOCALE)
}
