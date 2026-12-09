import { describe, expect, it, vi } from 'vitest';
import { gatewayModels } from '#/lib/ai/models';
import { assertManagedCoreModelAdvertised, listManagedCoreCallableModels } from './sub2api-managed.server';

const config = {
  adminKey: 'admin-test-only',
  environment: 'test' as const,
  groupId: 2,
  instanceId: 'sandbox-catalog',
  origin: 'http://127.0.0.1:8091',
  secret: 'synthetic-test-secret-not-a-real-key-123',
  maxRequestCostMicroUsd: 1_000_000,
};
const context = { apiKeyId: 'local-key', apiKeyHash: 'hash', userId: 'owner', workspaceId: 'workspace' };

describe('managed Sub2API callable model catalog', () => {
  it('returns only implemented models advertised to the exact native key', async () => {
    const fetchMock = vi.fn(async () => Response.json({
      object: 'list',
      data: [
        { id: 'gpt-5.6-sol', object: 'model' },
        { id: 'not-implemented-locally', object: 'model' },
      ],
    }));
    const resolveKey = vi.fn(async () => ({
      accountId: 'account', apiKey: 'native-user-key', coreKeyId: 7, coreUserId: 9,
    }));

    const models = await listManagedCoreCallableModels(context, { config, fetch: fetchMock, resolveKey });

    expect(models.map(model => model.id)).toEqual(['openai/gpt-5.6-sol']);
    expect(resolveKey).toHaveBeenCalledWith({ apiKeyId: 'local-key', userId: 'owner' }, config);
    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8091/v1/models', expect.objectContaining({
      headers: { accept: 'application/json', authorization: 'Bearer native-user-key' },
      redirect: 'error',
    }));
    expect(JSON.stringify(models)).not.toContain('native-user-key');
  });

  it('accepts the native manifest shape but does not expose virtual or non-OpenAI routes', async () => {
    const openAIModel = gatewayModels.find(model =>
      model.provider === 'openai' &&
      (model.capabilities.output as readonly string[]).includes('text'))!;
    const nonTextModel = gatewayModels.find(model =>
      model.provider === 'openai' &&
      !(model.capabilities.output as readonly string[]).includes('text'));
    const models = await listManagedCoreCallableModels(context, {
      config,
      fetch: vi.fn(async () => Response.json({ models: [
        { slug: openAIModel.upstreamModel },
        ...(nonTextModel ? [{ slug: nonTextModel.upstreamModel }] : []),
        { slug: 'gateway/auto' },
        { slug: 'claude-sonnet-4' },
      ] })),
      resolveKey: vi.fn(async () => ({ accountId: 'a', apiKey: 'key', coreKeyId: 1, coreUserId: 2 })),
    });
    expect(models.map(model => model.id)).toEqual([openAIModel.id]);
  });

  it('fails closed on missing identity, upstream errors, oversized or malformed inventories', async () => {
    const resolveKey = vi.fn(async () => ({ accountId: 'a', apiKey: 'key', coreKeyId: 1, coreUserId: 2 }));
    await expect(listManagedCoreCallableModels({ ...context, apiKeyId: null, apiKeyHash: null }, {
      config, resolveKey, resolveLocalApiKeyId: vi.fn(async () => null),
    })).rejects.toThrow('managed_core_api_key_required');
    await expect(listManagedCoreCallableModels(context, {
      config, resolveKey, fetch: vi.fn(async () => new Response(null, { status: 503 })),
    })).rejects.toThrow('managed_core_model_catalog_unavailable');
    await expect(listManagedCoreCallableModels(context, {
      config, resolveKey, fetch: vi.fn(async () => new Response('{}', { headers: { 'content-length': String(3 * 1024 * 1024) } })),
    })).rejects.toThrow('managed_core_model_catalog_invalid');
    await expect(listManagedCoreCallableModels(context, {
      config, resolveKey, fetch: vi.fn(async () => Response.json({ data: [{ id: '' }] })),
    })).rejects.toThrow('managed_core_model_catalog_invalid');
  });

  it('distinguishes an explicit native balance rejection from other catalog failures', async () => {
    const resolveKey = vi.fn(async () => ({ accountId: 'a', apiKey: 'key', coreKeyId: 1, coreUserId: 2 }));
    await expect(listManagedCoreCallableModels(context, {
      config, resolveKey, fetch: vi.fn(async () => Response.json({ code: 'INSUFFICIENT_BALANCE', message: 'private native detail' }, { status: 403 })),
    })).rejects.toThrow('managed_core_insufficient_balance');
    for (const body of [{ code: 'ACCESS_DENIED' }, { message: 'Insufficient account balance' }]) {
      await expect(listManagedCoreCallableModels(context, {
        config, resolveKey, fetch: vi.fn(async () => Response.json(body, { status: 403 })),
      })).rejects.toThrow('managed_core_model_catalog_unavailable');
    }
  });

  it('rechecks the exact native key allowlist before a paid dispatch', async () => {
    const transport = vi.fn(async () => Response.json({ data: [{ id: 'gpt-4.1-mini' }] }));
    await expect(assertManagedCoreModelAdvertised({
      apiKey: 'native-user-key', config, fetch: transport, upstreamModel: 'gpt-4.1-mini',
    })).resolves.toBeUndefined();
    await expect(assertManagedCoreModelAdvertised({
      apiKey: 'native-user-key', config, fetch: transport, upstreamModel: 'gpt-5.6-sol',
    })).rejects.toThrow('managed_core_model_not_allowed');
  });
});
