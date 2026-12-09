import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  finalize: vi.fn(), insertValues: vi.fn(), markDispatched: vi.fn(), reserve: vi.fn(),
  resolveKey: vi.fn(), updateSet: vi.fn(), advertise: vi.fn(),
}))

vi.mock('drizzle-orm', () => ({ eq: vi.fn(() => ({ operator: 'eq' })) }))
vi.mock('#/db/schema', () => ({ usageEvent: { id: 'usage_event.id' } }))
vi.mock('#/db', () => ({
  db: {
    insert: vi.fn(() => ({ values: mocks.insertValues })),
    update: vi.fn(() => ({ set: mocks.updateSet })),
  },
}))
vi.mock('#/lib/api-key-token-limit.server', () => ({
  finalizeApiKeyTokenReservation: mocks.finalize,
  markApiKeyTokenReservationDispatched: mocks.markDispatched,
  reserveApiKeyTokens: mocks.reserve,
}))
vi.mock('#/lib/background-tasks.server', () => ({ bindBackgroundTasks: (callback: unknown) => callback }))
vi.mock('#/lib/data-policy.server', () => ({
  getDataPolicyForUserId: vi.fn(async () => ({
    allowedProviders: [], ignoredProviders: [], zdrNonFrontier: false, zdrOpenAI: false,
  })),
}))
vi.mock('#/lib/sub2api-managed-account.server', () => ({ resolveManagedCoreKey: mocks.resolveKey }))
vi.mock('#/lib/sub2api-managed-client.server', () => ({
  readManagedCoreConfig: () => ({
    adminKey: 'unused', environment: 'test', groupId: 1, instanceId: 'sandbox-audit',
    maxRequestCostMicroUsd: 25_000, origin: 'http://127.0.0.1:8091', secret: 'x'.repeat(32),
  }),
}))
vi.mock('#/lib/sub2api-managed-inference-policy', () => ({ validateManagedCoreInferencePolicy: () => null }))
vi.mock('#/lib/sub2api-managed-native-policy-evidence', () => ({ assertManagedNativeModelPolicy: vi.fn() }))
vi.mock('#/lib/ai/runtime-model-sources/sub2api-managed.server', () => ({ assertManagedCoreModelAdvertised: mocks.advertise }))
vi.mock('#/lib/sub2api-managed-usage-recovery.server', () => ({ completeManagedUsageRecovery: vi.fn() }))

const { handleManagedCoreInference, readManagedGuardrailAuditCounts } = await import('./sub2api-managed-inference.server')

describe('managed core aggregate guardrail audit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.insertValues.mockResolvedValue(undefined)
    mocks.updateSet.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) })
    mocks.reserve.mockResolvedValue({ created: true })
    mocks.resolveKey.mockResolvedValue({ apiKey: 'native-key', coreKeyId: 8, coreUserId: 7 })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, {
      status: 204, headers: { 'x-client-request-id': 'native-request-1' },
    })))
  })

  it('persists aggregate counts on the initial pending usage row', async () => {
    await handleManagedCoreInference({
      actor: actor(), body: { messages: [{ role: 'user', content: '[redacted]' }] },
      endpoint: '/chat/completions', estimatedCostMicroUsd: 100, estimatedTokens: 12,
      generationId: 'gen-audit', guardrailFlagCount: 2, guardrailRedactionCount: 3,
      model: model(), request: new Request('https://gateway.example/v1/chat/completions'),
      requestId: 'req-audit',
    } as never)

    expect(mocks.insertValues).toHaveBeenCalledWith(expect.objectContaining({
      guardrailFlagCount: 2,
      guardrailRedactionCount: 3,
      streamAccountingState: 'pending',
    }))
  })

  it('returns a balance error before reservation or dispatch when native denies the catalog', async () => {
    mocks.advertise.mockRejectedValueOnce(new Error('managed_core_insufficient_balance'))
    const response = await handleManagedCoreInference({
      actor: actor(), body: {}, endpoint: '/chat/completions', estimatedCostMicroUsd: 100,
      estimatedTokens: 12, generationId: 'gen-no-balance', model: model(),
      request: new Request('https://gateway.example/v1/chat/completions'), requestId: 'req-no-balance',
    } as never)
    expect(response.status).toBe(402)
    expect(await response.json()).toMatchObject({ error: { code: 'insufficient_credits' } })
    expect(mocks.reserve).not.toHaveBeenCalled()
    expect(mocks.insertValues).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('defaults omitted counts to zero', () => {
    expect(readManagedGuardrailAuditCounts({})).toEqual({
      guardrailFlagCount: 0,
      guardrailRedactionCount: 0,
    })
  })

  it.each([-1, 1.5, 2_147_483_648, Number.NaN])(
    'rejects invalid count %s before account, reservation, database, or transport side effects',
    async invalid => {
      await expect(handleManagedCoreInference({
        actor: actor(), body: {}, endpoint: '/responses', estimatedCostMicroUsd: 100,
        estimatedTokens: 12, generationId: 'gen-invalid', guardrailFlagCount: invalid,
        model: model(), request: new Request('https://gateway.example/v1/responses'),
        requestId: 'req-invalid',
      } as never)).rejects.toThrow('managed_core_guardrail_audit_counts_invalid')

      expect(mocks.resolveKey).not.toHaveBeenCalled()
      expect(mocks.reserve).not.toHaveBeenCalled()
      expect(mocks.insertValues).not.toHaveBeenCalled()
      expect(fetch).not.toHaveBeenCalled()
    },
  )
})

function actor() {
  return {
    allowedModels: [], apiKeyHash: 'hash', apiKeyId: 'key', apiKeyName: 'Managed key',
    budgetResetInterval: 'monthly', canManageKeys: false, creatorUserId: 'user', expiresAt: null,
    includeByokUsageInLimits: true, lastUsedAt: null, monthlyBudgetMicroUsd: null,
    requestsPerMinute: 100, userId: 'user', workspaceId: 'workspace',
  }
}

function model() {
  return {
    id: 'openai/gpt-4.1-mini', name: 'GPT-4.1 Mini', provider: 'openai',
    upstreamModel: 'gpt-4.1-mini', capabilities: { contextWindow: 100_000, input: ['text'], output: ['text'] },
  }
}
