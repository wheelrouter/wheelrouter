import { describe, expect, it } from 'vitest'

import { readRouteAttemptReason, shouldFallback } from './fallback-policy'

describe('shouldFallback', () => {
  it('retries on rate limits (429)', () => {
    expect(shouldFallback(429)).toBe(true)
  })

  it('retries on upstream server errors (5xx)', () => {
    expect(shouldFallback(500)).toBe(true)
    expect(shouldFallback(502)).toBe(true) // adapter synthesizes 502 for network/timeout
    expect(shouldFallback(503)).toBe(true)
  })

  it('does not retry on success', () => {
    expect(shouldFallback(200)).toBe(false)
  })

  it('does not retry on client errors (4xx other than 429)', () => {
    expect(shouldFallback(400)).toBe(false)
    expect(shouldFallback(401)).toBe(false)
    expect(shouldFallback(403)).toBe(false)
    expect(shouldFallback(404)).toBe(false)
    expect(shouldFallback(422)).toBe(false)
  })
})

describe('readRouteAttemptReason', () => {
  it('labels the attempt by status class', () => {
    expect(readRouteAttemptReason(200)).toBe('selected')
    expect(readRouteAttemptReason(299)).toBe('selected')
    expect(readRouteAttemptReason(429)).toBe('rate_limited')
    expect(readRouteAttemptReason(500)).toBe('upstream_error')
    expect(readRouteAttemptReason(503)).toBe('upstream_error')
    expect(readRouteAttemptReason(400)).toBe('terminal_error')
    expect(readRouteAttemptReason(401)).toBe('terminal_error')
  })
})
