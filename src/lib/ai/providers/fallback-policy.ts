// Pure, provider-neutral classification for gateway route failover. Kept in its
// own module (no server-only imports) so the retry policy is unit-testable in
// isolation from the routing loop in `index.server.ts`.
//
// Failover retries the next candidate route only on transient upstream trouble:
// rate limits (429) and server-side errors (>=500, which also covers the 502
// the provider adapter synthesizes for network/timeout failures). Client-side
// errors (4xx other than 429) are terminal — failing over would not help and
// would waste quota — so the first such response is returned as-is.

export function shouldFallback(status: number) {
  return status === 429 || status >= 500
}

export type RouteAttemptReason =
  | 'selected'
  | 'rate_limited'
  | 'upstream_error'
  | 'terminal_error'

export function readRouteAttemptReason(status: number): RouteAttemptReason {
  if (status >= 200 && status < 300) {
    return 'selected'
  }

  if (status === 429) {
    return 'rate_limited'
  }

  if (status >= 500) {
    return 'upstream_error'
  }

  return 'terminal_error'
}
