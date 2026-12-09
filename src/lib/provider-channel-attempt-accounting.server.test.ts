import { describe, expect, it } from 'vitest'

import {
  attachProviderChannelAttemptAccountingEvidence,
  consumeProviderChannelAttemptAccountingEvidence,
} from './provider-channel-attempt-accounting.server'

const channelId = 'channel-1'

function validEvidence() {
  return {
    channelId,
    completionTokens: 0,
    outcome: 'provider_rejected_before_inference',
    promptTokens: 0,
    providerRequestId: 'provider-request-1',
    totalTokens: 0,
    upstreamCostMicroUsd: 0,
  }
}

describe('Provider Channel attempt accounting sidecar', () => {
  it('attaches exact frozen zero-cost evidence to a response', () => {
    const response = new Response(null, { status: 429 })

    expect(attachProviderChannelAttemptAccountingEvidence(
      response,
      validEvidence(),
    )).toBe(true)

    const evidence = consumeProviderChannelAttemptAccountingEvidence(
      response,
      channelId,
    )
    expect(evidence).toEqual(validEvidence())
    expect(Object.isFrozen(evidence)).toBe(true)
  })

  it('ignores forged upstream headers', () => {
    const response = new Response(null, {
      headers: {
        'x-ai-gateway-channel-id': channelId,
        'x-ai-gateway-prompt-tokens': '0',
        'x-ai-gateway-upstream-cost-micro-usd': '0',
      },
      status: 429,
    })

    expect(consumeProviderChannelAttemptAccountingEvidence(
      response,
      channelId,
    )).toBeNull()
  })

  it.each([
    ['wrong outcome', { ...validEvidence(), outcome: 'success' }],
    ['extra field', { ...validEvidence(), secret: 'do-not-read' }],
    ['non-zero prompt tokens', { ...validEvidence(), promptTokens: 1 }],
    ['non-zero completion tokens', { ...validEvidence(), completionTokens: 1 }],
    ['non-zero total tokens', { ...validEvidence(), totalTokens: 1 }],
    ['non-zero cost', { ...validEvidence(), upstreamCostMicroUsd: 1 }],
    ['negative zero', { ...validEvidence(), upstreamCostMicroUsd: -0 }],
    ['NaN cost', { ...validEvidence(), upstreamCostMicroUsd: Number.NaN }],
    ['infinite cost', { ...validEvidence(), upstreamCostMicroUsd: Infinity }],
    ['malformed channel id', { ...validEvidence(), channelId: '../channel' }],
    ['empty provider request id', { ...validEvidence(), providerRequestId: '' }],
    ['unbounded provider request id', {
      ...validEvidence(),
      providerRequestId: 'x'.repeat(257),
    }],
    ['control character in provider request id', {
      ...validEvidence(),
      providerRequestId: 'request\nsecret',
    }],
  ])('rejects %s', (_name, evidence) => {
    expect(attachProviderChannelAttemptAccountingEvidence(
      new Response(),
      evidence,
    )).toBe(false)
  })

  it('rejects accessors, symbols, and proxies without invoking hostile values', () => {
    const accessorEvidence = validEvidence()
    let getterCalled = false
    Object.defineProperty(accessorEvidence, 'channelId', {
      enumerable: true,
      get() {
        getterCalled = true
        throw new Error('secret')
      },
    })
    expect(attachProviderChannelAttemptAccountingEvidence(
      new Response(),
      accessorEvidence,
    )).toBe(false)
    expect(getterCalled).toBe(false)

    expect(attachProviderChannelAttemptAccountingEvidence(new Response(), {
      ...validEvidence(),
      [Symbol('forged')]: true,
    })).toBe(false)
    expect(attachProviderChannelAttemptAccountingEvidence(
      new Response(),
      new Proxy(validEvidence(), {}),
    )).toBe(false)
  })

  it('fails closed on identity mismatch and consumes the evidence', () => {
    const response = new Response()
    expect(attachProviderChannelAttemptAccountingEvidence(
      response,
      validEvidence(),
    )).toBe(true)

    expect(consumeProviderChannelAttemptAccountingEvidence(
      response,
      'channel-2',
    )).toBeNull()
    expect(consumeProviderChannelAttemptAccountingEvidence(
      response,
      channelId,
    )).toBeNull()
  })

  it('prevents replacement and replay across response identities', () => {
    const response = new Response()
    const otherResponse = new Response()
    expect(attachProviderChannelAttemptAccountingEvidence(
      response,
      validEvidence(),
    )).toBe(true)
    expect(attachProviderChannelAttemptAccountingEvidence(response, {
      ...validEvidence(),
      channelId: 'channel-2',
    })).toBe(false)
    expect(consumeProviderChannelAttemptAccountingEvidence(
      otherResponse,
      channelId,
    )).toBeNull()
    expect(consumeProviderChannelAttemptAccountingEvidence(
      response,
      channelId,
    )).not.toBeNull()
    expect(consumeProviderChannelAttemptAccountingEvidence(
      response,
      channelId,
    )).toBeNull()
  })

  it('does not serialize evidence into the response', () => {
    const response = new Response(null, { status: 429 })
    expect(attachProviderChannelAttemptAccountingEvidence(
      response,
      validEvidence(),
    )).toBe(true)

    expect(JSON.stringify(response)).not.toContain(channelId)
    expect([...response.headers]).toEqual([])
    expect(response.body).toBeNull()
  })

  it('accepts evidence without an optional provider request id', () => {
    const response = new Response()
    const { providerRequestId: _, ...evidence } = validEvidence()
    expect(attachProviderChannelAttemptAccountingEvidence(
      response,
      evidence,
    )).toBe(true)
    expect(consumeProviderChannelAttemptAccountingEvidence(
      response,
      channelId,
    )).toEqual(evidence)
  })
})
