import { PgDialect } from 'drizzle-orm/pg-core'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  insertResults: [] as Array<Array<Record<string, unknown>>>,
  selectResults: [] as Array<Array<Record<string, unknown>>>,
  updateResults: [] as Array<Array<Record<string, unknown>>>,
  values: vi.fn(),
  sets: [] as Array<Record<string, unknown>>,
  wheres: [] as Array<unknown>,
}))

function chain(result: () => unknown) {
  const query: Record<string, unknown> = {}
  for (const method of ['from', 'orderBy']) query[method] = () => query
  query.where = (where: unknown) => { state.wheres.push(where); return query }
  query.values = (value: Record<string, unknown>) => { state.values(value); return query }
  query.set = (value: Record<string, unknown>) => { state.sets.push(value); return query }
  query.returning = () => Promise.resolve(result())
  query.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve)
  return query
}

const db = {
  insert: vi.fn(() => chain(() => state.insertResults.shift() ?? [])),
  select: vi.fn(() => chain(() => state.selectResults.shift() ?? [])),
  update: vi.fn(() => chain(() => state.updateResults.shift() ?? [])),
}

vi.mock('#/db', () => ({ db }))

const {
  PROVIDER_CHANNEL_DEGRADED_THRESHOLD,
  PROVIDER_CHANNEL_FAILURE_COUNT_MAX,
  createProviderChannelForOperator,
  listProviderChannelsForOperator,
  listProviderChannelsForRuntime,
  recordProviderChannelFailure,
  recordProviderChannelSuccess,
  updateProviderChannelForOperator,
} = await import('./provider-channels.server')

const row = (patch: Record<string, unknown> = {}) => ({
  baseUrl: 'https://api.openai.com/v1',
  createdAt: new Date('2026-09-24T00:00:00.000Z'),
  dataPolicy: 'configurable',
  disabledAt: null,
  failureCount: 0,
  id: 'channel_openai_primary',
  keyReference: 'secret/provider/openai',
  lastErrorMessage: null,
  lastHealthyAt: null,
  name: 'OpenAI primary',
  priority: 10,
  provider: 'openai',
  regions: '["us"]',
  routingGroup: 'default',
  status: 'enabled',
  supportedModels: '["openai/gpt-5"]',
  supportsStreaming: true,
  supportsStructuredOutputs: true,
  supportsTools: true,
  updatedAt: new Date('2026-09-24T00:00:00.000Z'),
  weight: 100,
  ...patch,
})

beforeEach(() => {
  vi.clearAllMocks()
  state.insertResults = []
  state.selectResults = []
  state.updateResults = []
  state.sets = []
  state.wheres = []
})

describe('provider channel operator control plane', () => {
  it('lists safe records without returning key references', async () => {
    state.selectResults.push([row()])
    const [result] = await listProviderChannelsForOperator()
    expect(result).toMatchObject({
      id: 'channel_openai_primary',
      keyConfigured: true,
      regions: ['us'],
      supportedModels: ['openai/gpt-5'],
      features: { streaming: true, structuredOutputs: true, tools: true },
    })
    expect(result).not.toHaveProperty('keyReference')
  })

  it('projects the deterministic recovery timestamp for degraded channels', async () => {
    state.selectResults.push([row({ status: 'degraded', failureCount: 3 })])
    const [result] = await listProviderChannelsForOperator()
    expect(result.nextRecoveryProbeAt).toEqual(
      new Date('2026-09-24T00:00:30.000Z'),
    )
    expect(result).not.toHaveProperty('lastErrorMessage')
    expect(result).not.toHaveProperty('keyReference')
  })

  it.each(['enabled', 'disabled'])('projects null recovery for %s channels', async status => {
    state.selectResults.push([row({ status, failureCount: 8 })])
    const [result] = await listProviderChannelsForOperator()
    expect(result.nextRecoveryProbeAt).toBeNull()
  })

  it.each([
    { failureCount: Number.POSITIVE_INFINITY },
    { failureCount: -1 },
    { updatedAt: new Date(Number.NaN) },
    { status: 'unexpected' },
  ])('fails closed for malformed historical recovery state %#', async patch => {
    state.selectResults.push([row({ status: 'degraded', failureCount: 3, ...patch })])
    const [result] = await listProviderChannelsForOperator()
    expect(result.nextRecoveryProbeAt).toBeNull()
  })

  it('creates a narrowly validated channel but masks its credential reference', async () => {
    state.insertResults.push([row()])
    const result = await createProviderChannelForOperator({
      baseUrl: 'https://api.openai.com/v1',
      dataPolicy: 'configurable',
      keyReference: 'secret/provider/openai',
      name: ' OpenAI primary ',
      priority: 10,
      provider: 'openai',
      regions: ['us', 'us'],
      routingGroup: 'default',
      supportedModels: ['openai/gpt-5'],
      supportsStreaming: true,
      supportsStructuredOutputs: true,
      supportsTools: true,
      weight: 100,
    })
    expect(state.values).toHaveBeenCalledWith(expect.objectContaining({
      keyReference: 'secret/provider/openai',
      name: 'OpenAI primary',
      regions: '["us"]',
      status: 'enabled',
    }))
    expect(result).toMatchObject({ keyConfigured: true })
    expect(result).not.toHaveProperty('keyReference')
  })

  it('rejects malformed mutations before touching storage', async () => {
    await expect(createProviderChannelForOperator({ name: 'Missing provider' })).resolves.toEqual({ error: 'invalid_provider' })
    await expect(createProviderChannelForOperator({ name: 'OpenRouter shared channel', provider: 'openrouter' })).resolves.toEqual({ error: 'invalid_provider' })
    await expect(createProviderChannelForOperator({ name: 'Bad', provider: 'openai', priority: -1 })).resolves.toEqual({ error: 'invalid_priority' })
    await expect(updateProviderChannelForOperator('channel', { baseUrl: 'http://private.invalid' })).resolves.toEqual({ error: 'invalid_base_url' })
    await expect(updateProviderChannelForOperator('channel', { baseUrl: 'https://provider.example/v1?token=secret' })).resolves.toEqual({ error: 'invalid_base_url' })
    await expect(updateProviderChannelForOperator('channel', { keyReference: 'sk-raw-provider-key' })).resolves.toEqual({ error: 'invalid_key_reference' })
    await expect(updateProviderChannelForOperator('channel', { keyReference: 'secret/provider/../admin' })).resolves.toEqual({ error: 'invalid_key_reference' })
    await expect(updateProviderChannelForOperator('channel', {})).resolves.toEqual({ error: 'invalid_update' })
    expect(db.insert).not.toHaveBeenCalled()
    expect(db.update).not.toHaveBeenCalled()
  })

  it('updates only the requested channel and never returns the credential', async () => {
    state.updateResults.push([row({ status: 'disabled', disabledAt: new Date() })])
    const result = await updateProviderChannelForOperator('channel_openai_primary', { status: 'disabled', weight: 0 })
    expect(state.sets[0]).toMatchObject({ status: 'disabled', weight: 0 })
    const where = new PgDialect().sqlToQuery(state.wheres[0] as never)
    expect(where.params).toEqual(['channel_openai_primary'])
    expect(result).not.toHaveProperty('keyReference')
  })
})

describe('provider channel runtime and health', () => {
  it('lists only active runtime channels without credential references', async () => {
    state.selectResults.push([row({ status: 'degraded', failureCount: 3 })])
    const [result] = await listProviderChannelsForRuntime({ routingGroup: 'default' })
    expect(result).toMatchObject({
      status: 'degraded',
      failureCount: 3,
      nextRecoveryProbeAt: new Date('2026-09-24T00:00:30.000Z'),
    })
    expect(result).not.toHaveProperty('keyReference')
    expect(result).not.toHaveProperty('keyConfigured')
    expect(result.updatedAt).toEqual(new Date('2026-09-24T00:00:00.000Z'))
    const where = new PgDialect().sqlToQuery(state.wheres[0] as never)
    expect(where.params).toEqual(['enabled', 'degraded', 'default'])
  })

  it('records success by clearing transient health while preserving disabled status', async () => {
    state.updateResults.push([{ id: 'channel_openai_primary' }])
    await expect(recordProviderChannelSuccess('channel_openai_primary')).resolves.toBe(true)
    expect(state.sets[0]).toMatchObject({
      failureCount: 0,
      lastErrorMessage: null,
      lastHealthyAt: expect.any(Date),
      updatedAt: expect.any(Date),
    })
    const status = new PgDialect().sqlToQuery(state.sets[0].status as never)
    expect(status.sql).toContain("= 'degraded' then 'enabled'")
    expect(status.sql).toContain('else "provider_channel"."status"')
  })

  it('records a bounded failure and degrades at the threshold without disabling', async () => {
    state.updateResults.push([{ id: 'channel_openai_primary' }])
    await expect(recordProviderChannelFailure('channel_openai_primary')).resolves.toBe(true)
    expect(PROVIDER_CHANNEL_DEGRADED_THRESHOLD).toBe(3)
    expect(PROVIDER_CHANNEL_FAILURE_COUNT_MAX).toBe(1_000)
    expect(state.sets[0]).toMatchObject({
      lastErrorMessage: 'provider_request_failed',
      updatedAt: expect.any(Date),
    })
    const count = new PgDialect().sqlToQuery(state.sets[0].failureCount as never)
    expect(count.params).toContain(1_000)
    expect(count.sql).toContain('least')
    const status = new PgDialect().sqlToQuery(state.sets[0].status as never)
    expect(status.sql).toContain("= 'disabled' then 'disabled'")
    expect(status.sql).toContain("then 'degraded'")
    expect(status.params).toContain(3)
  })

  it('rejects invalid health identifiers without storage access', async () => {
    await expect(recordProviderChannelSuccess(' ')).resolves.toBe(false)
    await expect(recordProviderChannelFailure('x'.repeat(161))).resolves.toBe(false)
    expect(db.update).not.toHaveBeenCalled()
  })
})
