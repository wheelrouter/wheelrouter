import { PgDialect } from 'drizzle-orm/pg-core'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  deleteResults: [] as Array<Array<Record<string, unknown>>>,
  insertResults: [] as Array<Array<Record<string, unknown>>>,
  selectResults: [] as Array<Array<Record<string, unknown>>>,
  values: [] as Array<Record<string, unknown>>,
  wheres: [] as unknown[],
  offsets: [] as number[],
  limits: [] as number[],
}))

function chain(result: () => unknown) {
  const query: Record<string, unknown> = {}
  for (const method of ['from', 'orderBy']) query[method] = () => query
  query.where = (where: unknown) => { state.wheres.push(where); return query }
  query.offset = (offset: number) => { state.offsets.push(offset); return query }
  query.limit = (limit: number) => { state.limits.push(limit); return query }
  query.values = (value: Record<string, unknown>) => { state.values.push(value); return query }
  query.returning = () => Promise.resolve(result())
  query.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve)
  return query
}

const db = {
  delete: vi.fn(() => chain(() => state.deleteResults.shift() ?? [])),
  insert: vi.fn(() => chain(() => state.insertResults.shift() ?? [])),
  select: vi.fn(() => chain(() => state.selectResults.shift() ?? [])),
}
vi.mock('#/db', () => ({ db }))

const {
  FUSION_RUN_HISTORY_LIMIT,
  FUSION_RUN_JSON_BYTES_MAX,
  createFusionRunForUser,
  deleteFusionRunForUser,
  getFusionRunForUser,
  listFusionRunsForUser,
} = await import('./fusion-runs.server')

const candidate = (model: string, patch: Record<string, unknown> = {}) => ({
  content: `Answer from ${model}`,
  evidence: {
    cacheSourceId: null,
    generationId: 'generation_123',
    model,
    provider: model.split('/')[0],
    providerRequestId: 'request_123',
    providerResponseId: null,
    statusCode: 200,
    upstreamModel: model,
    usage: {
      completionTokens: 20,
      costMicroUsd: 42,
      isByok: false,
      promptTokens: 10,
      totalTokens: 30,
    },
  },
  error: null,
  model,
  pending: false,
  recovery: null,
  ...patch,
})
const validInput = (patch: Record<string, unknown> = {}) => ({
  candidates: [candidate('openai/gpt-5'), candidate('anthropic/claude-sonnet-4')],
  degradationReason: null,
  fused: candidate('openai/gpt-5'),
  fuserModel: 'openai/gpt-5',
  preset: 'quality',
  prompt: 'Compare these approaches.',
  selectedModels: ['openai/gpt-5', 'anthropic/claude-sonnet-4'],
  status: 'completed',
  userId: 'user_123',
  workspaceId: 'workspace_123',
  ...patch,
})
const storedRow = (patch: Record<string, unknown> = {}) => {
  const input = validInput()
  return {
    candidatesJson: JSON.stringify(input.candidates),
    createdAt: new Date('2026-09-24T00:00:00.000Z'),
    degradationReason: input.degradationReason,
    fusedJson: JSON.stringify(input.fused),
    fuserModel: input.fuserModel,
    id: 'fusion_123',
    preset: input.preset,
    prompt: input.prompt,
    selectedModels: JSON.stringify(input.selectedModels),
    status: input.status,
    updatedAt: new Date('2026-09-24T00:00:01.000Z'),
    userId: input.userId,
    workspaceId: input.workspaceId,
    ...patch,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  state.deleteResults = []
  state.insertResults = []
  state.selectResults = []
  state.values = []
  state.wheres = []
  state.offsets = []
  state.limits = []
})

describe('fusion run validation and retention', () => {
  it('creates a scoped run, persists bounded JSON, and prunes only stale scoped ids', async () => {
    state.insertResults.push([storedRow()])
    state.selectResults.push([{ id: 'fusion_old' }])
    state.deleteResults.push([{ id: 'fusion_old' }])
    const result = await createFusionRunForUser(validInput())
    expect(result).toMatchObject({ id: 'fusion_123', selectedModels: ['openai/gpt-5', 'anthropic/claude-sonnet-4'] })
    expect(state.values[0]).toMatchObject({
      userId: 'user_123',
      workspaceId: 'workspace_123',
      selectedModels: JSON.stringify(['openai/gpt-5', 'anthropic/claude-sonnet-4']),
    })
    expect(state.offsets).toEqual([FUSION_RUN_HISTORY_LIMIT])
    expect(db.delete).toHaveBeenCalledOnce()
    const pruneWhere = new PgDialect().sqlToQuery(state.wheres.at(-1) as never)
    expect(pruneWhere.params).toEqual(expect.arrayContaining(['user_123', 'workspace_123', 'fusion_old']))
  })

  it.each([
    [{ prompt: '' }, 'invalid_prompt'],
    [{ selectedModels: ['openai/gpt-5'] }, 'invalid_selected_models'],
    [{ selectedModels: ['openai/gpt-5', 'openai/gpt-5'] }, 'invalid_selected_models'],
    [{ fuserModel: 'bad model' }, 'invalid_fuser_model'],
    [{ preset: 'turbo' }, 'invalid_preset'],
    [{ status: 'running' }, 'invalid_status'],
    [{ degradationReason: 'provider_failed' }, 'invalid_degradation_reason'],
    [{ candidates: [{ ...candidate('openai/gpt-5'), extra: 'no' }, candidate('anthropic/claude-sonnet-4')] }, 'invalid_candidates'],
    [{ candidates: [candidate('openai/gpt-5', { pending: true }), candidate('anthropic/claude-sonnet-4')] }, 'invalid_candidates'],
    [{ candidates: [candidate('openai/gpt-5', { evidence: { usage: { costMicroUsd: Number.POSITIVE_INFINITY } } }), candidate('anthropic/claude-sonnet-4')] }, 'invalid_candidates'],
    [{ candidates: [candidate('openai/gpt-5', { recovery: { body: 'Retry', kind: 'unsafe' } }), candidate('anthropic/claude-sonnet-4')] }, 'invalid_candidates'],
    [{ fused: { ...candidate('openai/gpt-5'), recovery: { secret: 'no' } } }, 'invalid_fused_result'],
  ])('rejects invalid create input %j', async (patch, error) => {
    await expect(createFusionRunForUser(validInput(patch))).resolves.toEqual({ error })
    expect(db.insert).not.toHaveBeenCalled()
  })

  it('rejects candidate and fused JSON above the UTF-8 byte budget', async () => {
    const huge = '界'.repeat(Math.ceil(FUSION_RUN_JSON_BYTES_MAX / 3))
    await expect(createFusionRunForUser(validInput({
      candidates: [candidate('openai/gpt-5', { content: huge }), candidate('anthropic/claude-sonnet-4')],
    }))).resolves.toEqual({ error: 'invalid_json_size' })
    expect(db.insert).not.toHaveBeenCalled()
  })
})

describe('fusion run scoped reads and delete', () => {
  it('lists at most 30 scoped rows, parses JSON, and skips corrupted rows', async () => {
    state.selectResults.push([storedRow(), storedRow({ id: 'fusion_bad', candidatesJson: '{' })])
    const result = await listFusionRunsForUser({ userId: 'user_123', workspaceId: 'workspace_123' })
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({
      candidates: [{ evidence: { usage: { costMicroUsd: 42 } } }, expect.any(Object)],
      fused: { evidence: { generationId: 'generation_123' }, pending: false },
    })
    expect(state.limits).toEqual([30])
    const where = new PgDialect().sqlToQuery(state.wheres[0] as never)
    expect(where.params).toEqual(['user_123', 'workspace_123'])
  })

  it('gets and deletes only within the full user and workspace scope', async () => {
    state.selectResults.push([storedRow()])
    await expect(getFusionRunForUser({ id: 'fusion_123', userId: 'user_123', workspaceId: 'workspace_123' })).resolves.toMatchObject({ id: 'fusion_123' })
    let where = new PgDialect().sqlToQuery(state.wheres[0] as never)
    expect(where.params).toEqual(['fusion_123', 'user_123', 'workspace_123'])

    state.deleteResults.push([{ id: 'fusion_123' }])
    await expect(deleteFusionRunForUser({ id: 'fusion_123', userId: 'user_123', workspaceId: 'workspace_123' })).resolves.toBe(true)
    where = new PgDialect().sqlToQuery(state.wheres[1] as never)
    expect(where.params).toEqual(['fusion_123', 'user_123', 'workspace_123'])
  })

  it('fails closed for invalid scope and corrupted single rows', async () => {
    await expect(listFusionRunsForUser({ userId: ' ', workspaceId: 'workspace_123' })).resolves.toEqual([])
    await expect(deleteFusionRunForUser({ id: 'fusion_123', userId: 'user_123', workspaceId: '../other' })).resolves.toBe(false)
    expect(db.select).not.toHaveBeenCalled()
    expect(db.delete).not.toHaveBeenCalled()

    state.selectResults.push([storedRow({ selectedModels: '["duplicate","duplicate"]' })])
    await expect(getFusionRunForUser({ id: 'fusion_123', userId: 'user_123', workspaceId: 'workspace_123' })).resolves.toBeNull()
  })
})
