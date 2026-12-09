import { describe, expect, it } from 'vitest'

import {
  applyProviderDataDefaults,
  dataPolicyDisablesResponseCache,
  dataPolicyToProviderDefaults,
} from './data-policy-routing'

const ALLOW_ALL = { paidTrain: true, freeTrain: true, zdrNonFrontier: false }

describe('dataPolicyDisablesResponseCache', () => {
  it('disables cache for broad account ZDR', () => {
    expect(
      dataPolicyDisablesResponseCache({ ...ALLOW_ALL, zdrNonFrontier: true }, [
        'xai',
      ]),
    ).toBe(true)
    expect(
      dataPolicyDisablesResponseCache({ ...ALLOW_ALL, zdrNonFrontier: true }, [
        'openai',
        'anthropic',
        'gemini',
      ]),
    ).toBe(false)
  })

  it('applies provider-specific account ZDR only to matching requests', () => {
    const policy = { ...ALLOW_ALL, zdrOpenAI: true }
    expect(dataPolicyDisablesResponseCache(policy, ['openai'])).toBe(true)
    expect(dataPolicyDisablesResponseCache(policy, ['anthropic'])).toBe(false)
  })

  it('allows cache when no account ZDR setting matches', () => {
    expect(dataPolicyDisablesResponseCache(ALLOW_ALL, ['openai'])).toBe(false)
  })
})

describe('dataPolicyToProviderDefaults', () => {
  it('returns no defaults when training is allowed and ZDR is off', () => {
    expect(dataPolicyToProviderDefaults(ALLOW_ALL)).toEqual({})
  })

  it('denies data collection only when BOTH paid and free training are off', () => {
    expect(
      dataPolicyToProviderDefaults({
        ...ALLOW_ALL,
        paidTrain: false,
        freeTrain: false,
      }),
    ).toEqual({ data_collection: 'deny' })
    // One still allowed -> no deny.
    expect(
      dataPolicyToProviderDefaults({
        ...ALLOW_ALL,
        paidTrain: false,
        freeTrain: true,
      }),
    ).toEqual({})
    expect(
      dataPolicyToProviderDefaults({
        ...ALLOW_ALL,
        paidTrain: true,
        freeTrain: false,
      }),
    ).toEqual({})
  })

  it('sets zdr only when the non-frontier ZDR toggle is on', () => {
    expect(
      dataPolicyToProviderDefaults({ ...ALLOW_ALL, zdrNonFrontier: true }),
    ).toEqual({
      zdr: true,
    })
  })

  it('combines both when training disallowed and ZDR on', () => {
    expect(
      dataPolicyToProviderDefaults({
        paidTrain: false,
        freeTrain: false,
        zdrNonFrontier: true,
      }),
    ).toEqual({ data_collection: 'deny', zdr: true })
  })

  it('maps non-empty allowed/ignored provider lists to only/ignore', () => {
    expect(
      dataPolicyToProviderDefaults({
        ...ALLOW_ALL,
        allowedProviders: ['openai', 'anthropic'],
      }),
    ).toEqual({ only: ['openai', 'anthropic'] })
    expect(
      dataPolicyToProviderDefaults({ ...ALLOW_ALL, ignoredProviders: ['xai'] }),
    ).toEqual({ ignore: ['xai'] })
    // empty lists produce nothing
    expect(
      dataPolicyToProviderDefaults({
        ...ALLOW_ALL,
        allowedProviders: [],
        ignoredProviders: [],
      }),
    ).toEqual({})
  })
})

describe('applyProviderDataDefaults', () => {
  it('returns the body unchanged when there are no defaults', () => {
    const body = { model: 'x', provider: { only: ['openai'] } }
    expect(applyProviderDataDefaults(body, {})).toBe(body)
  })

  it('injects defaults into a body with no provider options', () => {
    const result = applyProviderDataDefaults(
      { model: 'x' },
      { data_collection: 'deny', zdr: true },
    )
    expect(result.provider).toEqual({ data_collection: 'deny', zdr: true })
  })

  it('merges defaults alongside existing provider options', () => {
    const result = applyProviderDataDefaults(
      { model: 'x', provider: { only: ['openai'] } },
      { data_collection: 'deny' },
    )
    expect(result.provider).toEqual({
      only: ['openai'],
      data_collection: 'deny',
    })
  })

  it('never overrides an explicit request value (snake_case or camelCase)', () => {
    const snake = applyProviderDataDefaults(
      { provider: { data_collection: 'allow' } },
      { data_collection: 'deny' },
    )
    expect((snake.provider as Record<string, unknown>).data_collection).toBe(
      'allow',
    )

    const camel = applyProviderDataDefaults(
      { provider: { dataCollection: 'allow' } },
      { data_collection: 'deny' },
    )
    expect(
      (camel.provider as Record<string, unknown>).data_collection,
    ).toBeUndefined()
    expect((camel.provider as Record<string, unknown>).dataCollection).toBe(
      'allow',
    )

    const zdr = applyProviderDataDefaults(
      { provider: { zdr: false } },
      { zdr: true },
    )
    expect((zdr.provider as Record<string, unknown>).zdr).toBe(true)
  })

  it('merges only/ignore lists, request wins', () => {
    const result = applyProviderDataDefaults(
      { model: 'x' },
      { only: ['openai'], ignore: ['xai'] },
    )
    expect(result.provider).toEqual({ only: ['openai'], ignore: ['xai'] })

    const kept = applyProviderDataDefaults(
      { provider: { only: ['anthropic'] } },
      { only: ['openai'] },
    )
    expect((kept.provider as Record<string, unknown>).only).toEqual([
      'anthropic',
    ])
  })

  it('does not mutate the original body', () => {
    const body = { model: 'x', provider: { only: ['openai'] } }
    applyProviderDataDefaults(body, { zdr: true })
    expect(body.provider).toEqual({ only: ['openai'] })
  })
})
