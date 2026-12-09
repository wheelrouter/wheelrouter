import { describe, expect, it } from 'vitest'

import { calculateAuthorizedPlatformCharge, captureUsageBillingTerms } from './usage-billing-terms'

function createInput() {
  return {
    identity: {
      gatewayRequestId: 'request-1',
      generationId: 'generation-1',
      userId: 'user-1',
      workspaceId: 'workspace-1',
      apiKeyId: 'key-1',
      surface: 'chat' as const,
    },
    price: {
      id: 'price-2026-09-10',
      modelId: 'openai/test-model',
      provider: 'openai' as const,
      upstreamPricing: {
        inputPerMillionUsd: 1,
        outputPerMillionUsd: 2,
      },
      platformChargePricing: {
        inputPerMillionUsd: 2,
        outputPerMillionUsd: 4,
        longContext: {
          promptTokenThreshold: 100,
          inputMultiplier: 2,
          outputMultiplier: 3,
        },
      },
    },
    fundingSource: { kind: 'platform' as const, provider: 'openai' as const },
    authorizedPlatformChargeMicroUsd: 1_000,
  }
}

describe('captured usage billing terms', () => {
  it('rejects an unknown funding source instead of treating it as platform funded', () => {
    for (const kind of ['', 'Platform', 'unknown', null, undefined, 123]) {
      const input = createInput()
      Reflect.set(input.fundingSource, 'kind', kind)
      expect(() => captureUsageBillingTerms(input)).toThrow('fundingSource.kind')
      expect(() => calculateAuthorizedPlatformCharge({ billingTerms: input, promptTokens: 10 }))
        .toThrow('fundingSource.kind')
    }
  })

  it('rejects missing or malformed identity before accepting or calculating a charge', () => {
    const invalidFields: Array<[string, unknown]> = [
      ...['gatewayRequestId', 'generationId', 'userId'].flatMap((field) =>
        ['', ' \t ', null, undefined, 123, {}].map((value): [string, unknown] => [field, value]),
      ),
      ...['workspaceId', 'apiKeyId'].flatMap((field) =>
        ['', ' \t ', undefined, 123, {}].map((value): [string, unknown] => [field, value]),
      ),
      ...['', 'completions', 'Chat', ' chat ', null, undefined, 123].map(
        (value): [string, unknown] => ['surface', value],
      ),
    ]
    for (const [field, value] of invalidFields) {
      const input = createInput()
      Reflect.set(input.identity, field, value)
      expect(() => captureUsageBillingTerms(input)).toThrow(`identity.${field}`)
      expect(() => calculateAuthorizedPlatformCharge({ billingTerms: input, promptTokens: 10 }))
        .toThrow(`identity.${field}`)
    }
    for (const value of [undefined, null, [], 'request-1']) {
      const input = createInput()
      Reflect.set(input, 'identity', value)
      expect(() => captureUsageBillingTerms(input)).toThrow('identity')
    }
  })

  it('accepts explicitly absent workspace and key ownership on each supported surface', () => {
    for (const surface of ['chat', 'responses', 'embeddings'] as const) {
      const input = createInput()
      const terms = captureUsageBillingTerms({
        ...input,
        identity: { ...input.identity, workspaceId: null, apiKeyId: null, surface },
      })
      expect(terms.identity).toEqual({
        ...input.identity, workspaceId: null, apiKeyId: null, surface,
      })
      expect(calculateAuthorizedPlatformCharge({ billingTerms: terms, promptTokens: 10 })).toBe(20)
    }
  })

  it('keeps the authorized request and ownership identity when its source changes', () => {
    const input = createInput()
    const terms = captureUsageBillingTerms(input)
    input.identity.generationId = 'another-generation'
    input.identity.userId = 'another-user'
    input.identity.workspaceId = 'another-workspace'
    input.identity.apiKeyId = 'another-key'

    expect(terms.identity).toEqual({
      gatewayRequestId: 'request-1',
      generationId: 'generation-1',
      userId: 'user-1',
      workspaceId: 'workspace-1',
      apiKeyId: 'key-1',
      surface: 'chat',
    })
    expect(Reflect.set(terms, 'identity', input.identity)).toBe(false)
    for (const field of Object.keys(terms.identity)) {
      expect(Reflect.set(terms.identity, field, 'replacement')).toBe(false)
    }
  })

  it('validates directly constructed terms rather than trusting their TypeScript shape', () => {
    const valid = createInput()
    const invalidTerms = [
      { ...valid, authorizedPlatformChargeMicroUsd: Number.NaN },
      { ...valid, price: { ...valid.price, id: '' } },
      { ...valid, price: { ...valid.price, modelId: '' } },
      { ...valid, price: { ...valid.price, platformChargePricing: { inputPerMillionUsd: Number.NaN, outputPerMillionUsd: 0 } } },
      { ...valid, price: { ...valid.price, upstreamPricing: { inputPerMillionUsd: Number.POSITIVE_INFINITY, outputPerMillionUsd: 0 } } },
      { ...valid, fundingSource: { kind: 'platform' as const, provider: 'anthropic' as const } },
      { ...valid, fundingSource: { kind: 'byok' as const, provider: 'openai' as const, credentialId: '' } },
    ]
    for (const billingTerms of invalidTerms) {
      expect(() => calculateAuthorizedPlatformCharge({ billingTerms, promptTokens: 10 })).toThrow()
    }
  })

  it('rejects an unidentified model or a different funding provider', () => {
    const input = createInput()
    expect(() => captureUsageBillingTerms({ ...input, price: { ...input.price, modelId: ' ' } })).toThrow('price.modelId')
    expect(() => captureUsageBillingTerms({
      ...input, fundingSource: { kind: 'platform', provider: 'anthropic' },
    })).toThrow('fundingSource.provider')
  })

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('rejects invalid rate or multiplier %s in either price schedule', (value) => {
    for (const schedule of ['upstreamPricing', 'platformChargePricing'] as const) {
      for (const field of ['inputPerMillionUsd', 'outputPerMillionUsd'] as const) {
        const input = createInput()
        input.price[schedule][field] = value
        expect(() => captureUsageBillingTerms(input)).toThrow(field)
      }
      for (const field of ['inputMultiplier', 'outputMultiplier'] as const) {
        const input = createInput()
        const longContext = { ...input.price.platformChargePricing.longContext, [field]: value }
        input.price[schedule] = { ...input.price.platformChargePricing, longContext }
        expect(() => captureUsageBillingTerms(input)).toThrow(field)
      }
    }
  })

  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])('rejects invalid long-context threshold %s', (value) => {
    for (const schedule of ['upstreamPricing', 'platformChargePricing'] as const) {
      const input = createInput()
      input.price[schedule] = {
        ...input.price.platformChargePricing,
        longContext: { ...input.price.platformChargePricing.longContext, promptTokenThreshold: value },
      }
      expect(() => captureUsageBillingTerms(input)).toThrow('promptTokenThreshold')
    }
  })

  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid token usage %s before calculating a charge',
    (tokens) => {
      const billingTerms = captureUsageBillingTerms(createInput())
      expect(() => calculateAuthorizedPlatformCharge({ billingTerms, promptTokens: tokens })).toThrow('promptTokens')
      expect(() => calculateAuthorizedPlatformCharge({ billingTerms, completionTokens: tokens })).toThrow('completionTokens')
    },
  )

  it('permits the exact authorized charge and rejects one micro-USD over it', () => {
    const input = createInput()
    const equalTerms = captureUsageBillingTerms({ ...input, authorizedPlatformChargeMicroUsd: 240 })
    expect(calculateAuthorizedPlatformCharge({ billingTerms: equalTerms, promptTokens: 100, completionTokens: 10 })).toBe(240)
    const shortTerms = captureUsageBillingTerms({ ...input, authorizedPlatformChargeMicroUsd: 239 })
    expect(() => calculateAuthorizedPlatformCharge({ billingTerms: shortTerms, promptTokens: 100, completionTokens: 10 }))
      .toThrowError(expect.objectContaining({ code: 'platform_charge_authorization_exceeded' }))
    const zeroTerms = captureUsageBillingTerms({ ...input, authorizedPlatformChargeMicroUsd: 0 })
    expect(calculateAuthorizedPlatformCharge({ billingTerms: zeroTerms })).toBe(0)
  })

  it('charges captured platform rates with the existing long-context threshold rule', () => {
    const input = createInput()
    const billingTerms = captureUsageBillingTerms(input)
    input.price.platformChargePricing.inputPerMillionUsd = 99
    expect(calculateAuthorizedPlatformCharge({ billingTerms, promptTokens: 100, completionTokens: 10 })).toBe(240)
    expect(calculateAuthorizedPlatformCharge({ billingTerms, promptTokens: 101, completionTokens: 10 })).toBe(524)
  })

  it('requires BYOK identity without equating upstream payment to zero platform authorization', () => {
    const fundingSource = { kind: 'byok' as const, provider: 'openai' as const, credentialId: 'byok-1' }
    const terms = captureUsageBillingTerms({ ...createInput(), fundingSource })
    fundingSource.credentialId = 'changed'
    expect(terms.fundingSource).toEqual({ kind: 'byok', provider: 'openai', credentialId: 'byok-1' })
    expect(terms.authorizedPlatformChargeMicroUsd).toBe(1_000)
    expect(() => captureUsageBillingTerms({
      ...createInput(), fundingSource: { ...fundingSource, credentialId: ' ' },
    })).toThrow('fundingSource.credentialId')
  })

  it('rejects a blank price version instead of capturing an untraceable price', () => {
    const input = createInput()
    input.price.id = '  '
    expect(() => captureUsageBillingTerms(input)).toThrow('price.id')
  })

  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid platform authorization %s',
    (amount) => {
      expect(() => captureUsageBillingTerms({
        ...createInput(), authorizedPlatformChargeMicroUsd: amount,
      })).toThrow('authorizedPlatformChargeMicroUsd')
    },
  )

  it('prevents callers from changing captured terms, including nested rates and funding', () => {
    const input = createInput()
    const terms = captureUsageBillingTerms(input)

    expect(Reflect.set(terms, 'authorizedPlatformChargeMicroUsd', 9_000)).toBe(false)
    expect(Reflect.set(terms.price, 'id', 'replacement')).toBe(false)
    expect(Reflect.set(terms.price.upstreamPricing, 'inputPerMillionUsd', 9)).toBe(false)
    expect(Reflect.set(terms.price.platformChargePricing, 'outputPerMillionUsd', 9)).toBe(false)
    expect(Reflect.set(terms.price.platformChargePricing.longContext!, 'inputMultiplier', 9)).toBe(false)
    expect(Reflect.set(terms.fundingSource, 'provider', 'anthropic')).toBe(false)
    expect(input.price.id).toBe('price-2026-09-10')
  })

  it('keeps request-time pricing and authorization when the source changes', () => {
    const input = createInput()
    const terms = captureUsageBillingTerms(input)

    input.price.id = 'next-price'
    input.price.modelId = 'openai/another-model'
    input.price.upstreamPricing.inputPerMillionUsd = 90
    input.price.platformChargePricing.outputPerMillionUsd = 80
    input.price.platformChargePricing.longContext.inputMultiplier = 70
    input.authorizedPlatformChargeMicroUsd = 60

    expect(terms.price).toEqual({
      id: 'price-2026-09-10',
      modelId: 'openai/test-model',
      provider: 'openai',
      upstreamPricing: { inputPerMillionUsd: 1, outputPerMillionUsd: 2 },
      platformChargePricing: {
        inputPerMillionUsd: 2,
        outputPerMillionUsd: 4,
        longContext: {
          promptTokenThreshold: 100,
          inputMultiplier: 2,
          outputMultiplier: 3,
        },
      },
    })
    expect(terms.authorizedPlatformChargeMicroUsd).toBe(1_000)
    expect(terms.fundingSource).toEqual({ kind: 'platform', provider: 'openai' })
  })
})
