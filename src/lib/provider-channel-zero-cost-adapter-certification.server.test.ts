import { describe, expect, it, vi } from 'vitest'

import { consumeProviderChannelAttemptAccountingEvidence } from './provider-channel-attempt-accounting.server'
import {
  createProviderChannelZeroCostCertificationRegistry,
  defaultProviderChannelZeroCostCertificationRegistry,
  type ProviderChannelZeroCostCertificationInput,
  type ProviderChannelZeroCostCertifierInput,
} from './provider-channel-zero-cost-adapter-certification.server'

const provider = 'fixture-provider'
const channelId = 'fixture-channel-1'

function validClaim(status = 429) {
  return {
    channelId,
    completionTokens: 0,
    outcome: 'provider_rejected_before_inference',
    promptTokens: 0,
    provider,
    status,
    totalTokens: 0,
    upstreamCostMicroUsd: 0,
  }
}

function certificationInput(
  response = new Response(null, { status: 429 }),
): ProviderChannelZeroCostCertificationInput {
  return {
    adapterEvidence: Object.freeze({ code: 'fixture-capacity-rejection-v1' }),
    channelId,
    provider,
    response,
  }
}

describe('provider-specific zero-cost rejection certification', () => {
  it('keeps the production/default registry empty', async () => {
    const response = new Response(null, { status: 429 })
    expect(defaultProviderChannelZeroCostCertificationRegistry.supports(provider)).toBe(false)
    expect(defaultProviderChannelZeroCostCertificationRegistry.registrationCount).toBe(0)
    await expect(defaultProviderChannelZeroCostCertificationRegistry.certify(
      certificationInput(response),
    )).resolves.toEqual({ status: 'unsupported_provider' })
    expect(consumeProviderChannelAttemptAccountingEvidence(response, channelId)).toBeNull()
  })

  it('certifies an injected fixture and attaches exact single-use evidence to the same response', async () => {
    const certifier = vi.fn((_input: ProviderChannelZeroCostCertifierInput) => validClaim())
    const registry = createProviderChannelZeroCostCertificationRegistry([
      { provider, certifier },
    ])
    const response = new Response('untrusted body', {
      headers: { 'x-forged-zero-cost': 'true' },
      status: 429,
    })

    await expect(registry.certify(certificationInput(response))).resolves.toEqual({
      status: 'certified',
    })
    expect(certifier).toHaveBeenCalledOnce()
    expect(certifier.mock.calls[0]?.[0]).toEqual({
      adapterEvidence: { code: 'fixture-capacity-rejection-v1' },
      channelId,
      provider,
      responseStatus: 429,
    })
    expect('response' in (certifier.mock.calls[0]?.[0] ?? {})).toBe(false)
    expect(consumeProviderChannelAttemptAccountingEvidence(
      new Response(null, { status: 429 }),
      channelId,
    )).toBeNull()
    expect(consumeProviderChannelAttemptAccountingEvidence(response, channelId)).toEqual({
      channelId,
      completionTokens: 0,
      outcome: 'provider_rejected_before_inference',
      promptTokens: 0,
      totalTokens: 0,
      upstreamCostMicroUsd: 0,
    })
    expect(consumeProviderChannelAttemptAccountingEvidence(response, channelId)).toBeNull()
  })

  it('requires exact registered provider identity and bounded channel identity', async () => {
    const certifier = vi.fn(() => validClaim())
    const registry = createProviderChannelZeroCostCertificationRegistry([
      { provider, certifier },
    ])

    await expect(registry.certify({
      ...certificationInput(),
      provider: 'Fixture-Provider',
    })).resolves.toEqual({ status: 'invalid_identity' })
    await expect(registry.certify({
      ...certificationInput(),
      provider: 'other-provider',
    })).resolves.toEqual({ status: 'unsupported_provider' })
    await expect(registry.certify({
      ...certificationInput(),
      channelId: `c${'x'.repeat(128)}`,
    })).resolves.toEqual({ status: 'invalid_identity' })
    expect(certifier).not.toHaveBeenCalled()
  })

  it.each([200, 201, 301, 400, 401, 403, 404, 409, 422])(
    'rejects unsafe fallback status %i before calling the certifier',
    async (status) => {
      const certifier = vi.fn(() => validClaim(status))
      const registry = createProviderChannelZeroCostCertificationRegistry([
        { provider, certifier },
      ])
      await expect(registry.certify(certificationInput(
        new Response(null, { status }),
      ))).resolves.toEqual({ status: 'unsafe_response_status' })
      expect(certifier).not.toHaveBeenCalled()
    },
  )

  it.each([429, 500, 502, 599])(
    'allows an injected provider certifier to assess fallback status %i',
    async (status) => {
      const certifier = vi.fn(() => validClaim(status))
      const registry = createProviderChannelZeroCostCertificationRegistry([
        { provider, certifier },
      ])
      const response = new Response(null, { status })

      await expect(registry.certify(certificationInput(response))).resolves
        .toEqual({ status: 'certified' })
      expect(certifier).toHaveBeenCalledOnce()
      expect(consumeProviderChannelAttemptAccountingEvidence(response, channelId))
        .not.toBeNull()
    },
  )

  it.each([
    ['provider mismatch', { ...validClaim(), provider: 'other-provider' }],
    ['channel mismatch', { ...validClaim(), channelId: 'other-channel' }],
    ['status mismatch', { ...validClaim(), status: 422 }],
    ['non-zero tokens', { ...validClaim(), totalTokens: 1 }],
    ['negative zero cost', { ...validClaim(), upstreamCostMicroUsd: -0 }],
    ['extra property', { ...validClaim(), rawError: 'must-not-escape' }],
    ['missing property', (() => {
      const { status: _, ...claim } = validClaim()
      return claim
    })()],
  ])('denies malformed claim: %s', async (_name, claim) => {
    const response = new Response(null, { status: 429 })
    const registry = createProviderChannelZeroCostCertificationRegistry([
      { provider, certifier: () => claim },
    ])
    await expect(registry.certify(certificationInput(response))).resolves.toEqual({
      status: 'denied',
    })
    expect(consumeProviderChannelAttemptAccountingEvidence(response, channelId)).toBeNull()
  })

  it('denies accessors and proxies without invoking claim getters', async () => {
    const accessorClaim = validClaim()
    let getterCalled = false
    Object.defineProperty(accessorClaim, 'channelId', {
      enumerable: true,
      get() {
        getterCalled = true
        throw new Error('raw secret')
      },
    })

    for (const claim of [accessorClaim, new Proxy(validClaim(), {})]) {
      const registry = createProviderChannelZeroCostCertificationRegistry([
        { provider, certifier: () => claim },
      ])
      await expect(registry.certify(certificationInput())).resolves.toEqual({
        status: 'denied',
      })
    }
    expect(getterCalled).toBe(false)
  })

  it('collapses thrown errors, rejections, and aborts to a safe denial', async () => {
    const thrown = createProviderChannelZeroCostCertificationRegistry([{
      provider,
      certifier() { throw new Error('secret URL and raw provider error') },
    }])
    await expect(thrown.certify(certificationInput())).resolves.toEqual({ status: 'denied' })

    const rejected = createProviderChannelZeroCostCertificationRegistry([{
      provider,
      certifier: () => Promise.reject(new Error('raw response')),
    }])
    await expect(rejected.certify(certificationInput())).resolves.toEqual({ status: 'denied' })

    const controller = new AbortController()
    controller.abort('secret reason')
    const certifier = vi.fn(() => validClaim())
    const aborted = createProviderChannelZeroCostCertificationRegistry([{ provider, certifier }])
    await expect(aborted.certify({
      ...certificationInput(),
      signal: controller.signal,
    })).resolves.toEqual({ status: 'denied' })
    expect(certifier).not.toHaveBeenCalled()

    const lateController = new AbortController()
    const pending = createProviderChannelZeroCostCertificationRegistry([{
      provider,
      certifier: () => new Promise(() => undefined),
    }])
    const result = pending.certify({
      ...certificationInput(),
      signal: lateController.signal,
    })
    lateController.abort('private reason')
    await expect(result).resolves.toEqual({ status: 'denied' })
  })

  it('does not use response headers or body as certification heuristics', async () => {
    const response = new Response(JSON.stringify({
      certified: true,
      promptTokens: 0,
      upstreamCostMicroUsd: 0,
    }), {
      headers: {
        'x-provider-channel-certified': 'true',
        'x-provider-cost': '0',
      },
      status: 429,
    })
    const registry = createProviderChannelZeroCostCertificationRegistry([{
      provider,
      certifier: () => null,
    }])

    await expect(registry.certify(certificationInput(response))).resolves.toEqual({
      status: 'denied',
    })
    expect(consumeProviderChannelAttemptAccountingEvidence(response, channelId)).toBeNull()
    expect(response.bodyUsed).toBe(false)
  })

  it('performs no fetch and no real Provider operation', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const registry = createProviderChannelZeroCostCertificationRegistry([{
      provider,
      certifier: () => validClaim(503),
    }])

    await expect(registry.certify(certificationInput(
      new Response(null, { status: 503 }),
    ))).resolves.toEqual({ status: 'certified' })
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })

  it('does not expose claims, URLs, secrets, or raw errors in results', async () => {
    const registry = createProviderChannelZeroCostCertificationRegistry([{
      provider,
      certifier: () => ({
        ...validClaim(),
        secret: 'provider-secret',
        url: 'https://provider.invalid/private',
      }),
    }])
    const result = await registry.certify(certificationInput())
    expect(result).toEqual({ status: 'denied' })
    expect(JSON.stringify(result)).toBe('{"status":"denied"}')
  })
})
