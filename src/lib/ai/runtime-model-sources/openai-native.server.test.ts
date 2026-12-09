import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { gatewayModels } from '#/lib/ai/models'
import { openRouterDiscoverySnapshot } from '#/lib/openrouter-discovery-catalog.snapshot'
import {
  buildNativeOpenAIChatModels,
  listNativeOpenAIChatModels,
  resetNativeOpenAIModelCatalogCache,
} from './openai-native.server'

const observedAt = '2026-10-31T00:00:00.000Z'
const env = {
  LOCAL_NATIVE_OPENAI_CATALOG_ENABLED: 'true',
  NODE_ENV: 'development',
  OPENAI_API_KEY: 'native-unit-test-key',
}
beforeEach(resetNativeOpenAIModelCatalogCache)
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs() })

describe('native OpenAI account Chat catalog', () => {
  it('intersects account IDs, implemented Chat endpoints and known pricing', () => {
    const models = buildNativeOpenAIChatModels({ data: [
      { id: 'gpt-4o' }, { id: 'gpt-4.1-mini' }, { id: 'gpt-6.1-sol' },
      { id: 'gpt-5-pro' }, { id: 'gpt-5.1-codex' }, { id: 'gpt-3.5-turbo-instruct' },
      { id: 'gpt-image-1' }, { id: 'text-embedding-3-small' }, { id: 'unknown-chat' },
    ] }, observedAt)
    expect(models.map(model => model.id)).toEqual([
      'openai/gpt-4.1-mini', 'openai/gpt-6.1-sol', 'openai/gpt-4o',
    ])
    expect(models.every(model => model.provider === 'openai' && !model.fallbacks)).toBe(true)
    expect(models.find(model => model.id === 'openai/gpt-6.1-sol')?.pricing)
      .toEqual(gatewayModels.find(model => model.id === 'openai/gpt-6.1-sol')?.pricing)
    expect(models.find(model => model.id === 'openai/gpt-6.1-sol')).toMatchObject({
      capabilities: { input: ['text'], output: ['text'] },
    })
    expect(models.find(model => model.id === 'openai/gpt-6.1-sol')?.categories)
      .not.toContain('multimodal')
    expect(models.find(model => model.id === 'openai/gpt-4o')).toMatchObject({
      upstreamModel: 'gpt-4o', catalogObservedAt: observedAt,
      capabilities: { input: ['text'], output: ['text'] },
    })
  })

  it('does not promote the public catalog when the account advertises no models', () => {
    expect(buildNativeOpenAIChatModels({ data: [] }, observedAt)).toEqual([])
  })

  it('excludes expired models and missing or invalid token pricing', () => {
    const original = openRouterDiscoverySnapshot.models.find(model => model.id === 'openai/gpt-4o')!
    for (const model of [
      { ...original, expirationDate: '2000-01-01' },
      { ...original, pricing: { prompt: null, completion: '0' } },
      { ...original, pricing: { prompt: '-1', completion: '0' } },
      { ...original, pricing: { prompt: '', completion: '0' } },
    ]) {
      expect(buildNativeOpenAIChatModels({ data: [{ id: 'gpt-4o' }] }, observedAt, [model])).toEqual([])
    }
  })

  it('excludes account models whose shutdown date has passed but keeps future shutdowns', () => {
    const models = buildNativeOpenAIChatModels({ data: [
      { id: 'gpt-4.1-nano', shutdown_date: '2026-10-23' },
      { id: 'gpt-4o', shutdown_date: '2027-01-14' },
      { id: 'gpt-6.1-sol', shutdown_date: null },
    ] }, observedAt)
    expect(models.map(model => model.id)).toEqual(['openai/gpt-6.1-sol', 'openai/gpt-4o'])
  })

  it.each([{}, { data: 'models' }, { data: [{ id: '../secret' }] }, { data: [null] }])(
    'rejects malformed provider envelopes %j', payload => {
      expect(() => buildNativeOpenAIChatModels(payload, observedAt)).toThrow('native_openai_catalog_invalid')
    },
  )

  it('is opt-in and rejects production, fixture, relay and managed configurations before network I/O', async () => {
    const transport = vi.fn()
    expect(await listNativeOpenAIChatModels({}, transport)).toEqual([])
    for (const override of [
      { NODE_ENV: 'production' }, { OPENAI_API_KEY: 'fixture-key' },
      { OPENAI_BASE_URL: 'https://example.com/v1' },
      { OPENAI_BASE_URL: 'https://api.openai.com/v1?key=x' },
      { SUB2API_ENABLED: 'true' }, { SUB2API_MANAGED_ENABLED: 'true' },
    ]) {
      await expect(listNativeOpenAIChatModels({ ...env, ...override }, transport))
        .rejects.toThrow('native_openai_catalog_configuration_invalid')
    }
    expect(transport).not.toHaveBeenCalled()
  })

  it('caches by credential fingerprint, not globally across accounts', async () => {
    const transport = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [{ id: 'gpt-4o' }] }))
      .mockResolvedValueOnce(Response.json({ data: [{ id: 'gpt-4.1-mini' }] }))
    expect((await listNativeOpenAIChatModels(env, transport)).map(model => model.id)).toEqual(['openai/gpt-4o'])
    await listNativeOpenAIChatModels(env, transport)
    expect(transport).toHaveBeenCalledTimes(1)
    expect((await listNativeOpenAIChatModels({ ...env, OPENAI_API_KEY: 'rotated-key' }, transport))
      .map(model => model.id)).toEqual(['openai/gpt-4.1-mini'])
    expect(transport.mock.calls[0]?.[0]).toBe('https://api.openai.com/v1/models')
    expect(transport.mock.calls[0]?.[1].redirect).toBe('error')
  })

  it('fails closed on authentication failure, malformed or oversized responses', async () => {
    for (const response of [
      Response.json({ error: { message: 'private upstream diagnostic' } }, { status: 401 }),
      new Response('not json'),
      new Response('x'.repeat(2 * 1024 * 1024 + 1)),
    ]) {
      expect(await listNativeOpenAIChatModels(env, vi.fn().mockResolvedValue(response))).toEqual([])
    }
  })

  it('does not fall back to an expired account catalog on network failure', async () => {
    vi.useFakeTimers()
    const transport = vi.fn().mockResolvedValueOnce(Response.json({ data: [{ id: 'gpt-4o' }] }))
      .mockRejectedValueOnce(new Error('upstream unavailable'))
    expect(await listNativeOpenAIChatModels(env, transport)).toHaveLength(1)
    vi.advanceTimersByTime(60_001)
    expect(await listNativeOpenAIChatModels(env, transport)).toEqual([])
  })
})
