import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  insertResults: [] as Array<Array<Record<string, unknown>>>,
  insertedValues: [] as Array<Array<Record<string, unknown>>>,
  selectResults: [] as Array<Array<Record<string, unknown>>>,
}))

function queryChain(result: () => unknown) {
  const query: Record<string, unknown> = {}
  const passthrough = () => query

  for (const method of ['from', 'where', 'limit', 'onConflictDoNothing']) {
    query[method] = passthrough
  }
  query.values = (values: Array<Record<string, unknown>>) => {
    state.insertedValues.push(values)
    return query
  }
  query.returning = () => Promise.resolve(result())
  query.then = (resolve: (value: unknown) => unknown) =>
    Promise.resolve(result()).then(resolve)

  return query
}

const db = {
  insert: vi.fn(() => queryChain(() => state.insertResults.shift() ?? [])),
  select: vi.fn(() => queryChain(() => state.selectResults.shift() ?? [])),
}

vi.mock('#/db', () => ({ db }))

const {
  assignOpenRouterGuardrailKeysForUser,
  assignOpenRouterGuardrailMembersForUser,
} = await import('#/lib/guardrails.server')

const guardrailRow = {
  id: 'guardrail-1',
}

beforeEach(() => {
  vi.clearAllMocks()
  state.insertResults = []
  state.insertedValues = []
  state.selectResults = []
})

describe('guardrail assignment persistence integrity', () => {
  it('deduplicates key hashes and writes each new assignment once', async () => {
    state.selectResults.push(
      [guardrailRow],
      [{ keyHash: 'key-a' }, { keyHash: 'key-b' }],
      [],
    )
    state.insertResults.push([{ id: 'assignment-a' }, { id: 'assignment-b' }])

    await expect(
      assignOpenRouterGuardrailKeysForUser('user-1', 'guardrail-1', [
        ' key-a ',
        'key-a',
        'key-b',
      ]),
    ).resolves.toEqual({ assigned_count: 2 })

    expect(db.insert).toHaveBeenCalledTimes(1)
    expect(state.insertedValues).toHaveLength(1)
    expect(state.insertedValues[0]).toEqual([
      expect.objectContaining({ keyHash: 'key-a' }),
      expect.objectContaining({ keyHash: 'key-b' }),
    ])
  })

  it('does not write key assignments that already exist', async () => {
    state.selectResults.push(
      [guardrailRow],
      [{ keyHash: 'key-a' }],
      [{ keyHash: 'key-a' }],
    )

    await expect(
      assignOpenRouterGuardrailKeysForUser('user-1', 'guardrail-1', [
        'key-a',
        'key-a',
      ]),
    ).resolves.toEqual({ assigned_count: 0 })

    expect(db.insert).not.toHaveBeenCalled()
  })

  it('reports only key rows actually inserted when a concurrent write wins', async () => {
    state.selectResults.push([guardrailRow], [{ keyHash: 'key-a' }], [])
    state.insertResults.push([])

    await expect(
      assignOpenRouterGuardrailKeysForUser('user-1', 'guardrail-1', ['key-a']),
    ).resolves.toEqual({ assigned_count: 0 })

    expect(db.insert).toHaveBeenCalledTimes(1)
    expect(state.insertedValues[0]).toEqual([
      expect.objectContaining({ keyHash: 'key-a' }),
    ])
  })

  it('applies the same deduplication and actual-insert count to members', async () => {
    state.selectResults.push([guardrailRow], [])
    state.insertResults.push([{ id: 'member-assignment-a' }])

    await expect(
      assignOpenRouterGuardrailMembersForUser('user-1', 'guardrail-1', [
        ' member-a ',
        'member-a',
        'member-b',
      ]),
    ).resolves.toEqual({ assigned_count: 1 })

    expect(db.insert).toHaveBeenCalledTimes(1)
    expect(state.insertedValues[0]).toEqual([
      expect.objectContaining({ memberUserId: 'member-a' }),
      expect.objectContaining({ memberUserId: 'member-b' }),
    ])
  })

  it('does not write member assignments that already exist', async () => {
    state.selectResults.push(
      [guardrailRow],
      [{ memberUserId: 'member-a' }],
    )

    await expect(
      assignOpenRouterGuardrailMembersForUser('user-1', 'guardrail-1', [
        'member-a',
        'member-a',
      ]),
    ).resolves.toEqual({ assigned_count: 0 })

    expect(db.insert).not.toHaveBeenCalled()
  })
})
