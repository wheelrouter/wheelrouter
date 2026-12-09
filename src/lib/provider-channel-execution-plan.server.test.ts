import { inspect } from 'node:util'

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProviderChannelSecretStoreReader } from './provider-channel-secret-store.server'

const selectRuntimeProviderChannels = vi.fn()
vi.mock('#/lib/provider-channel-routing.server', () => ({
  selectRuntimeProviderChannels,
}))

const { buildProviderChannelExecutionPlan } = await import(
  './provider-channel-execution-plan.server'
)

const required = { json: false, stream: true, tools: false }
const channel = (patch: Record<string, unknown> = {}) => ({
  baseUrl: 'https://api.openai.com/v1',
  dataPolicy: 'configurable',
  failureCount: 0,
  features: { streaming: true, structuredOutputs: true, tools: true },
  id: 'openai-primary',
  lastHealthyAt: null,
  name: 'OpenAI primary',
  nextRecoveryProbeAt: null,
  priority: 10,
  provider: 'openai',
  regions: ['us'],
  routingGroup: 'default',
  status: 'enabled',
  supportedModels: ['openai/gpt-5'],
  updatedAt: new Date('2026-09-24T00:00:00.000Z'),
  weight: 100,
  ...patch,
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('provider channel execution plan', () => {
  it('preserves selected order and exposes dispatch fields only by explicit access', async () => {
    selectRuntimeProviderChannels.mockResolvedValue([
      channel(),
      channel({
        baseUrl: 'https://api.anthropic.com/',
        id: 'anthropic-secondary',
        provider: 'anthropic',
      }),
    ])
    const plan = await buildProviderChannelExecutionPlan({
      environment: {
        ANTHROPIC_CHANNEL_KEY: 'anthropic-secret',
        OPENAI_CHANNEL_KEY: 'openai-secret',
      },
      keyReferencesByChannelId: {
        'anthropic-secondary': 'env:ANTHROPIC_CHANNEL_KEY',
        'openai-primary': 'env:OPENAI_CHANNEL_KEY',
      },
      model: 'openai/gpt-5',
      providerOrder: ['openai', 'anthropic'],
      requestSeed: 'request-1',
      required,
    })

    expect(plan.attempts.map((attempt) => attempt.channelId)).toEqual([
      'openai-primary',
      'anthropic-secondary',
    ])
    expect(plan.attempts[0]).toMatchObject({
      apiKey: 'openai-secret',
      baseUrl: 'https://api.openai.com/v1',
      channelId: 'openai-primary',
      provider: 'openai',
    })
    expect(Object.keys(plan.attempts[0] ?? {})).toEqual([])
    expect(Object.keys(plan)).toEqual(['diagnostics'])
    expect(plan.diagnostics).toEqual([
      { channelId: 'openai-primary', code: 'ready', provider: 'openai', status: 'ready' },
      { channelId: 'anthropic-secondary', code: 'ready', provider: 'anthropic', status: 'ready' },
    ])
  })

  it('uses only the injected environment and never ambient process.env', async () => {
    selectRuntimeProviderChannels.mockResolvedValue([channel()])
    const original = process.env.PROVIDER_EXECUTION_PLAN_KEY
    process.env.PROVIDER_EXECUTION_PLAN_KEY = 'ambient-secret'
    try {
      const plan = await buildProviderChannelExecutionPlan({
        environment: { PROVIDER_EXECUTION_PLAN_KEY: 'injected-secret' },
        keyReferencesByChannelId: {
          'openai-primary': 'env:PROVIDER_EXECUTION_PLAN_KEY',
        },
        model: 'openai/gpt-5',
        required,
      })
      expect(plan.attempts[0]?.apiKey).toBe('injected-secret')
    } finally {
      if (original === undefined) delete process.env.PROVIDER_EXECUTION_PLAN_KEY
      else process.env.PROVIDER_EXECUTION_PLAN_KEY = original
    }
  })

  it('uses an explicitly injected secret-store reader for secret references', async () => {
    selectRuntimeProviderChannels.mockResolvedValue([channel()])
    const readSecret = vi.fn<ProviderChannelSecretStoreReader>(
      async () => 'stored-provider-secret',
    )

    const plan = await buildProviderChannelExecutionPlan({
      environment: {},
      keyReferencesByChannelId: {
        'openai-primary': 'secret/providers/openai/primary',
      },
      model: 'openai/gpt-5',
      required,
      secretStoreReader: readSecret,
    })

    expect(readSecret).toHaveBeenCalledOnce()
    expect(readSecret.mock.calls[0]![0].path).toBe('providers/openai/primary')
    expect(plan.attempts[0]?.apiKey).toBe('stored-provider-secret')
    expect(JSON.stringify(plan)).not.toContain('stored-provider-secret')
    expect(JSON.stringify(plan)).not.toContain('providers/openai/primary')
  })

  it('skips unavailable credentials and invalid base URLs with fixed safe codes', async () => {
    selectRuntimeProviderChannels.mockResolvedValue([
      channel({ id: 'missing' }),
      channel({ id: 'placeholder' }),
      channel({ id: 'secret-store' }),
      channel({ baseUrl: 'https://provider.example/v1?token=leaked', id: 'bad-url' }),
      channel({ id: 'ready' }),
    ])
    const plan = await buildProviderChannelExecutionPlan({
      environment: {
        PLACEHOLDER: 'replace-me',
        READY: 'real-key',
      },
      keyReferencesByChannelId: {
        'bad-url': 'env:READY',
        missing: 'env:MISSING',
        placeholder: 'env:PLACEHOLDER',
        ready: 'env:READY',
        'secret-store': 'secret/providers/openai/primary',
      },
      model: 'openai/gpt-5',
      required,
    })

    expect(plan.attempts.map((attempt) => attempt.channelId)).toEqual(['ready'])
    expect(plan.diagnostics.map(({ channelId, code, status }) => ({ channelId, code, status }))).toEqual([
      { channelId: 'missing', code: 'missing_value', status: 'skipped' },
      { channelId: 'placeholder', code: 'placeholder_value', status: 'skipped' },
      { channelId: 'secret-store', code: 'secret_store_unavailable', status: 'skipped' },
      { channelId: 'bad-url', code: 'invalid_base_url', status: 'skipped' },
      { channelId: 'ready', code: 'ready', status: 'ready' },
    ])
  })

  it('does not leak URL or credential material through serialization, spread, or inspection', async () => {
    const secret = 'sk-provider-sensitive-value'
    const baseUrl = 'https://sensitive-host.example/v1'
    const reference = 'env:PRIVATE_CHANNEL_KEY'
    selectRuntimeProviderChannels.mockResolvedValue([channel({ baseUrl })])
    const plan = await buildProviderChannelExecutionPlan({
      environment: { PRIVATE_CHANNEL_KEY: secret },
      keyReferencesByChannelId: { 'openai-primary': reference },
      model: 'openai/gpt-5',
      required,
    })

    for (const publicView of [JSON.stringify(plan), inspect(plan), JSON.stringify({ ...plan })]) {
      expect(publicView).not.toContain(secret)
      expect(publicView).not.toContain(baseUrl)
      expect(publicView).not.toContain(reference)
      expect(publicView).not.toContain('PRIVATE_CHANNEL_KEY')
    }
    expect(JSON.parse(JSON.stringify(plan))).toEqual({ diagnostics: plan.diagnostics })
  })

  it('returns an empty immutable plan when no channel is selectable', async () => {
    selectRuntimeProviderChannels.mockResolvedValue([])
    const plan = await buildProviderChannelExecutionPlan({
      environment: {},
      keyReferencesByChannelId: {},
      model: 'openai/gpt-5',
      required,
    })

    expect(plan.attempts).toEqual([])
    expect(plan.diagnostics).toEqual([])
    expect(Object.isFrozen(plan)).toBe(true)
    expect(Object.isFrozen(plan.attempts)).toBe(true)
    expect(Object.isFrozen(plan.diagnostics)).toBe(true)
  })
})
