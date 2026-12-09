import { describe, expect, it } from 'vitest'

import {
  signObservabilityWebhook,
  verifyObservabilityWebhookSignature,
} from './observability-webhook-signing'

const body = '{"event":"completed","id":"evt_123"}'
const secret = 'test-secret'
const timestamp = 1_700_000_000

describe('observability webhook signing', () => {
  it('produces stable timestamp and HMAC-SHA256 headers', () => {
    expect(signObservabilityWebhook(body, secret, timestamp)).toEqual({
      'x-ai-gateway-timestamp': '1700000000',
      'x-ai-gateway-signature':
        'v1=9f7334a754055c7224c02c68438543f70de12552da6de3cc67b576d868c59089',
    })
  })

  it('changes the signature when the body changes', () => {
    const original = signObservabilityWebhook(body, secret, timestamp)
    const changed = signObservabilityWebhook(
      '{"event":"failed","id":"evt_123"}',
      secret,
      timestamp,
    )

    expect(changed['x-ai-gateway-signature']).not.toBe(
      original['x-ai-gateway-signature'],
    )
  })

  it('changes the signature when the timestamp changes', () => {
    const original = signObservabilityWebhook(body, secret, timestamp)
    const changed = signObservabilityWebhook(body, secret, timestamp + 1)

    expect(changed['x-ai-gateway-signature']).not.toBe(
      original['x-ai-gateway-signature'],
    )
  })

  it('verifies a valid signature', () => {
    const headers = signObservabilityWebhook(body, secret, timestamp)

    expect(
      verifyObservabilityWebhookSignature(
        body,
        secret,
        timestamp,
        headers['x-ai-gateway-signature'],
      ),
    ).toBe(true)
  })

  it.each([
    '',
    'not-a-signature',
    'v2=9f7334a754055c7224c02c68438543f70de12552da6de3cc67b576d868c59089',
    'v1=ABC34A754055C7224C02C68438543F70DE12552DA6DE3CC67B576D868C59089',
    'v1=1234',
  ])('rejects malformed signature %j', (signature) => {
    expect(
      verifyObservabilityWebhookSignature(body, secret, timestamp, signature),
    ).toBe(false)
  })

  it('rejects a signature produced with a different secret', () => {
    const signature = signObservabilityWebhook(
      body,
      'different-secret',
      timestamp,
    )['x-ai-gateway-signature']

    expect(
      verifyObservabilityWebhookSignature(body, secret, timestamp, signature),
    ).toBe(false)
  })

  it.each([
    ['body', null, secret, timestamp],
    ['secret', body, '', timestamp],
    ['secret', body, null, timestamp],
    ['timestamp', body, secret, -1],
    ['timestamp', body, secret, 1.5],
    ['timestamp', body, secret, Number.MAX_SAFE_INTEGER + 1],
  ] as const)('rejects an invalid %s without exposing input', (_, rawBody, rawSecret, rawTimestamp) => {
    const invoke = () =>
      signObservabilityWebhook(
        rawBody as string,
        rawSecret as string,
        rawTimestamp,
      )

    expect(invoke).toThrow()

    try {
      invoke()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      expect(message).not.toContain(body)
      expect(message).not.toContain(secret)
    }
  })
})
