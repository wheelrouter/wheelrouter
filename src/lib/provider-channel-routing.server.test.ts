import { beforeEach, describe, expect, it, vi } from 'vitest'

const listProviderChannelsForRuntime = vi.fn()
vi.mock('#/lib/provider-channels.server', () => ({ listProviderChannelsForRuntime }))

const { selectRuntimeProviderChannels } = await import('./provider-channel-routing.server')

const required = { json: false, stream: false, tools: false }
const channel = (patch: Record<string, unknown> = {}) => ({
  baseUrl: 'https://api.openai.com/v1',
  dataPolicy: 'configurable',
  failureCount: 0,
  features: { streaming: true, structuredOutputs: true, tools: true },
  id: 'openai-primary',
  lastHealthyAt: new Date('2026-09-24T00:00:00.000Z'),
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

describe('runtime provider channel routing bridge', () => {
  it('applies provider order and priority while preserving safe runtime fields', async () => {
    listProviderChannelsForRuntime.mockResolvedValue([
      channel({ id: 'openai-low', priority: 20 }),
      channel({ id: 'openai-high', priority: 5 }),
      channel({
        id: 'anthropic-first',
        priority: 100,
        provider: 'anthropic',
        supportedModels: [],
      }),
    ])
    const selected = await selectRuntimeProviderChannels({
      model: 'openai/gpt-5',
      providerOrder: ['anthropic', 'openai'],
      required,
      routingGroup: 'default',
    })
    expect(selected.map(({ id }) => id)).toEqual([
      'anthropic-first',
      'openai-high',
      'openai-low',
    ])
    expect(selected[0]).toMatchObject({
      baseUrl: 'https://api.openai.com/v1',
      dataPolicy: 'configurable',
      regions: ['us'],
    })
    expect(listProviderChannelsForRuntime).toHaveBeenCalledWith({ routingGroup: 'default' })
  })

  it('passes a deterministic seed through weighted selection', async () => {
    listProviderChannelsForRuntime.mockResolvedValue([
      channel({ id: 'heavy', weight: 9 }),
      channel({ id: 'light', weight: 1 }),
    ])
    const select = (requestSeed: string) => selectRuntimeProviderChannels({
      model: 'openai/gpt-5',
      requestSeed,
      required,
    })
    const first = await select('repeatable-request')
    const second = await select('repeatable-request')
    expect(second.map(({ id }) => id)).toEqual(first.map(({ id }) => id))

    const firstChoices = await Promise.all(Array.from({ length: 60 }, async (_, index) =>
      (await select(`request-${index}`))[0]?.id,
    ))
    expect(new Set(firstChoices)).toEqual(new Set(['heavy', 'light']))
    expect(firstChoices.filter((id) => id === 'heavy').length).toBeGreaterThan(
      firstChoices.filter((id) => id === 'light').length,
    )
  })

  it('filters the runtime inventory to an explicit provider allowlist', async () => {
    listProviderChannelsForRuntime.mockResolvedValue([
      channel({ id: 'openai-primary', provider: 'openai' }),
      channel({ id: 'anthropic-primary', provider: 'anthropic', supportedModels: [] }),
    ])

    const selected = await selectRuntimeProviderChannels({
      allowedProviders: ['anthropic'],
      model: 'openai/gpt-5',
      required,
    })

    expect(selected.map(({ id }) => id)).toEqual(['anthropic-primary'])
  })

  it('holds degraded channels in cooldown and admits only a due recovery probe', async () => {
    listProviderChannelsForRuntime.mockResolvedValue([
      channel({ id: 'healthy' }),
      channel({
        failureCount: 3,
        id: 'degraded',
        status: 'degraded',
        updatedAt: new Date('2026-09-24T00:00:00.000Z'),
      }),
    ])

    const cooling = await selectRuntimeProviderChannels({
      model: 'openai/gpt-5',
      now: new Date('2026-09-24T00:00:29.999Z'),
      required,
    })
    const due = await selectRuntimeProviderChannels({
      model: 'openai/gpt-5',
      now: new Date('2026-09-24T00:00:30.000Z'),
      required,
    })

    expect(cooling.map(({ id }) => id)).toEqual(['healthy'])
    expect(due.map(({ id }) => id)).toEqual(['healthy', 'degraded'])
    expect(due[1]?.nextRecoveryProbeAt).toEqual(
      new Date('2026-09-24T00:00:30.000Z'),
    )
  })

  it('drops unknown providers and malformed rows without poisoning valid inventory', async () => {
    listProviderChannelsForRuntime.mockResolvedValue([
      channel({ id: 'unknown', provider: 'attacker-provider' }),
      channel({ id: 'openrouter-byok-only', provider: 'openrouter' }),
      channel({ id: 'negative', priority: -1 }),
      channel({ id: 'bad-capability', features: { streaming: 'yes', structuredOutputs: true, tools: true } }),
      channel({ id: 'secret-url', baseUrl: 'https://provider.example/v1?token=secret' }),
      channel({ id: 'valid' }),
    ])
    const selected = await selectRuntimeProviderChannels({
      model: 'openai/gpt-5',
      required,
    })
    expect(selected.map(({ id }) => id)).toEqual(['valid'])
  })

  it('rebuilds an allowlisted safe record instead of forwarding unexpected fields', async () => {
    listProviderChannelsForRuntime.mockResolvedValue([
      channel({
        authorization: 'Bearer secret',
        keyReference: 'vault/provider/openai',
      }),
    ])
    const selected = await selectRuntimeProviderChannels({
      model: 'openai/gpt-5',
      required,
    })
    const serialized = JSON.stringify(selected)
    expect(serialized).not.toContain('Bearer secret')
    expect(serialized).not.toContain('vault/provider/openai')
    expect(selected[0]).not.toHaveProperty('authorization')
    expect(selected[0]).not.toHaveProperty('keyReference')
  })

  it('fails open with an empty inventory and a fixed safe warning', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    listProviderChannelsForRuntime.mockRejectedValue(new Error('postgres at secret.internal failed'))
    await expect(selectRuntimeProviderChannels({
      model: 'openai/gpt-5',
      required,
    })).resolves.toEqual([])
    expect(warning).toHaveBeenCalledWith('Provider channel inventory unavailable (non-fatal).')
    expect(warning).not.toHaveBeenCalledWith(expect.stringContaining('secret.internal'))
    warning.mockRestore()
  })

  it('rejects malformed selection input without loading inventory', async () => {
    await expect(selectRuntimeProviderChannels({
      model: 'bad model',
      required,
    })).resolves.toEqual([])
    expect(listProviderChannelsForRuntime).not.toHaveBeenCalled()
  })
})
