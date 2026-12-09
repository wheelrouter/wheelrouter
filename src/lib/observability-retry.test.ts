import { describe, expect, it } from 'vitest'

import {
  OBSERVABILITY_DELIVERY_MAX_ATTEMPTS,
  isRetryableObservabilityDeliveryError,
  observabilityRetryDelayMs,
} from './observability-retry'

describe('observability webhook retry policy', () => {
  it('caps delivery at three total attempts with short bounded delays', () => {
    expect(OBSERVABILITY_DELIVERY_MAX_ATTEMPTS).toBe(3)
    expect(observabilityRetryDelayMs(0)).toBeNull()
    expect(observabilityRetryDelayMs(1)).toBe(100)
    expect(observabilityRetryDelayMs(2)).toBe(500)
    expect(observabilityRetryDelayMs(3)).toBeNull()
    expect(observabilityRetryDelayMs(4)).toBeNull()
  })

  it.each([408, 425, 429, 500, 502, 599])(
    'retries transient HTTP status %s',
    (status) => {
      expect(isRetryableObservabilityDeliveryError({ status })).toBe(true)
      expect(isRetryableObservabilityDeliveryError({ statusCode: String(status) })).toBe(true)
    },
  )

  it.each([400, 401, 403, 404, 409, 422, 499])(
    'does not retry permanent HTTP status %s',
    (status) => {
      expect(isRetryableObservabilityDeliveryError({ status })).toBe(false)
    },
  )

  it.each([
    'dns_lookup_failed',
    'EAI_AGAIN',
    'ECONNREFUSED',
    'ECONNRESET',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'EPIPE',
    'ETIMEDOUT',
    'UND_ERR_CONNECT_TIMEOUT',
    'UND_ERR_SOCKET',
    'request_aborted',
    'transport_failed',
  ])('retries allowlisted network code %s', (code) => {
    expect(isRetryableObservabilityDeliveryError({ code })).toBe(true)
  })

  it.each(['AbortError', 'TimeoutError', 'NetworkError'])(
    'retries platform %s errors',
    (name) => {
      expect(isRetryableObservabilityDeliveryError({ name })).toBe(true)
    },
  )

  it('reads a structured cause without inspecting messages', () => {
    expect(isRetryableObservabilityDeliveryError({
      cause: { code: 'ECONNRESET', message: 'https://secret.example/token' },
    })).toBe(true)
    expect(isRetryableObservabilityDeliveryError({
      message: 'ECONNRESET https://secret.example/token',
    })).toBe(false)
  })

  it.each([
    'dns_rejected',
    'ERR_INVALID_URL',
    'OBSERVABILITY_WEBHOOK_INVALID_URL',
    'PRIVATE_ADDRESS',
    'PUBLIC_ADDRESS_REQUIRED',
    'SSRF_REJECTED',
    'WEBHOOK_SSRF_REJECTED',
    'url_rejected',
  ])('never retries URL or SSRF rejection code %s', (code) => {
    expect(isRetryableObservabilityDeliveryError({ code })).toBe(false)
    expect(isRetryableObservabilityDeliveryError({ code, status: 503 })).toBe(false)
  })

  it('treats an HTTP status as authoritative over a network-like code', () => {
    expect(isRetryableObservabilityDeliveryError({ code: 'ECONNRESET', status: 400 })).toBe(false)
    expect(isRetryableObservabilityDeliveryError({ code: 'http_rejected', status: 429 })).toBe(true)
    expect(isRetryableObservabilityDeliveryError({ code: 'http_rejected', status: 422 })).toBe(false)
    expect(isRetryableObservabilityDeliveryError({ code: 'http_rejected' })).toBe(false)
  })

  it('does not retry unknown logic errors or malformed shapes', () => {
    expect(isRetryableObservabilityDeliveryError(new Error('logic failed'))).toBe(false)
    expect(isRetryableObservabilityDeliveryError({ code: 'INVARIANT_VIOLATION' })).toBe(false)
    expect(isRetryableObservabilityDeliveryError({ status: 200 })).toBe(false)
    expect(isRetryableObservabilityDeliveryError({ code: 'ECONNRESET', status: 0 })).toBe(true)
    expect(isRetryableObservabilityDeliveryError(null)).toBe(false)
  })
})
