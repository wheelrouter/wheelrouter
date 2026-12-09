import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gatewayModels } from '#/lib/ai/models'
import {
  buildSub2ApiCallableModels,
  listSub2ApiKeyCallableModels,
  resetSub2ApiKeyCatalogCache,
} from './sub2api-key.server'
import { parseCallableModelCatalogSnapshot } from '#/lib/ai/callable-model-catalog'
import { createEligibleModelEvidence } from '#/lib/ai/model-catalog-evidence'

const env = {
  NODE_ENV: 'development',
  LOCAL_SUB2API_CATALOG_ENABLED: 'true',
  SUB2API_ENABLED: 'true',
  SUB2API_PROVIDERS: 'openai',
  SUB2API_BASE_URL: 'http://127.0.0.1:8088/v1',
  SUB2API_OPENAI_API_KEY: 'sub2api-test-key',
}
const observedAt = '2026-10-31T00:00:00.000Z'
beforeEach(resetSub2ApiKeyCatalogCache)
afterEach(() => { vi.useRealTimers() })

describe('Sub2API user-key callable catalog', () => {
  it('intersects advertised IDs with implemented text-chat routes only', () => {
    const models = buildSub2ApiCallableModels({ data: [
      { id: 'gpt-5.6-sol' }, { id: 'gpt-6-astra' }, { id: 'not-in-registry' },
      { id: 'text-embedding-3-small' },
    ] }, 'openai', observedAt)
    expect(models.map(model => model.id)).toEqual(['openai/gpt-6-astra', 'openai/gpt-5.6-sol'])
    expect(models.every(model => !model.fallbacks &&
      model.capabilities.input.join() === 'text' &&
      model.capabilities.output.join() === 'text')).toBe(true)
    expect(models.find(model => model.id === 'openai/gpt-5.6-sol')?.pricing).toEqual(
      gatewayModels.find(model => model.id === 'openai/gpt-5.6-sol')?.pricing,
    )
  })

  it('preserves the distinction between Sub2API eligibility and a live verified call', () => {
    const [model] = buildSub2ApiCallableModels({ data: [{ id: 'gpt-6-astra' }] }, 'openai', observedAt)
    const snapshot = parseCallableModelCatalogSnapshot({
      catalog_contract: {
        count: {
          basis: 'workspace_eligible_catalog',
          filters_applied: ['sub2api_user_key_model_visibility'],
          input_rows_basis: 'after_source_eligibility_before_exact_model_id_deduplication',
          input_rows: 1, rows_deduplicated: 0, returned: 1,
        },
        observed_at: observedAt, schema_version: 1, tier: 'eligible',
      },
      data: [{
        ...model,
        catalog_evidence: createEligibleModelEvidence({
          observedAt, source: 'sub2api_user_catalog', workspaceId: 'workspace-1',
        }),
      }],
      source: 'sub2api_account', workspace_id: 'workspace-1',
    })
    expect(snapshot.data[0]?.catalogEvidence?.eligible?.source).toBe('sub2api_user_catalog')
    expect(snapshot.data[0]?.catalogEvidence?.live_verified).toBeNull()
  })

  it('fetches the configured user key model list and caches by key fingerprint', async () => {
    const transport = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [{ id: 'gpt-5.6-sol' }, { id: 'gpt-6-astra' }] }))
      .mockResolvedValueOnce(Response.json({ data: [{ id: 'gpt-6-astra' }] }))
    const models = await listSub2ApiKeyCallableModels(env, transport)
    expect(models.map(model => model.id)).toEqual(['openai/gpt-6-astra', 'openai/gpt-5.6-sol'])
    await listSub2ApiKeyCallableModels(env, transport)
    expect(transport).toHaveBeenCalledTimes(1)
    expect(transport.mock.calls[0]?.[0]).toBe('http://127.0.0.1:8088/v1/models')
    expect(transport.mock.calls[0]?.[1]).toMatchObject({
      redirect: 'error',
      headers: { authorization: 'Bearer sub2api-test-key' },
    })
    const rotated = await listSub2ApiKeyCallableModels({
      ...env, SUB2API_OPENAI_API_KEY: 'rotated-sub2api-test-key',
    }, transport)
    expect(rotated.map(model => model.id)).toEqual(['openai/gpt-6-astra'])
  })

  it('is opt-in and rejects production, direct provider key, managed and unsupported configurations', async () => {
    const transport = vi.fn()
    expect(await listSub2ApiKeyCallableModels({}, transport)).toEqual([])
    for (const override of [
      { NODE_ENV: 'production' }, { OPENAI_API_KEY: 'direct-openai-key' },
      { SUB2API_MANAGED_ENABLED: 'true' }, { SUB2API_PROVIDERS: 'openrouter' },
    ]) {
      await expect(listSub2ApiKeyCallableModels({ ...env, ...override }, transport))
        .rejects.toThrow('sub2api_catalog_configuration_invalid')
    }
    expect(transport).not.toHaveBeenCalled()
  })

  it('fails closed on invalid envelopes, provider failures and expired cache entries', async () => {
    for (const payload of [{}, { data: 'invalid' }, { data: [{ id: '' }] }]) {
      expect(() => buildSub2ApiCallableModels(payload, 'openai', observedAt))
        .toThrow('sub2api_catalog_invalid')
    }
    const transport = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [{ id: 'gpt-5.6-sol' }] }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
    vi.useFakeTimers()
    expect(await listSub2ApiKeyCallableModels(env, transport)).toHaveLength(1)
    vi.advanceTimersByTime(60_001)
    expect(await listSub2ApiKeyCallableModels(env, transport)).toEqual([])
  })
})
