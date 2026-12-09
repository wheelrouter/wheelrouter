import { Socket } from 'node:net'
import { DrizzleQueryError } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { generationContent, workspace } from '#/db/schema'
import { DEFAULT_GENERATION_CONTENT_SNAPSHOT_LIMITS } from './generation-content-snapshot'

type PolicyRow = {
  apiKeyIds: string | null
  enabled: boolean
  samplingRatePpm: number
}

type StoredContent = {
  apiKeyId: string
  expiresAt: Date
  generationId: string
  inputJson: string
  outputJson: string
  userId: string
}

const mocks = vi.hoisted(() => {
  const limit = vi.fn<() => Promise<PolicyRow[]>>()
  const where = vi.fn(() => ({ limit }))
  const from = vi.fn((_table: unknown) => ({ where }))
  const select = vi.fn(() => ({ from }))
  const onConflictDoUpdate = vi.fn<(conflict: {
    set: Pick<StoredContent, 'expiresAt' | 'inputJson' | 'outputJson'>
    target: unknown
  }) => Promise<void>>()
  const values = vi.fn((_row: StoredContent) => ({ onConflictDoUpdate }))
  const insert = vi.fn((_table: unknown) => ({ values }))

  return {
    config: { enabled: true, retentionDays: 7 },
    from,
    insert,
    limit,
    onConflictDoUpdate,
    select,
    values,
    where,
  }
})

// Never import the real connection or inspect runtime configuration.
vi.mock('#/db', () => ({
  db: { select: mocks.select, insert: mocks.insert },
}))
vi.mock('./generation-content-retention-config', () => ({
  readGenerationContentRetentionConfig: () => mocks.config,
}))
vi.mock('./usage-ledger-scope.server', () => ({
  currentUsageLedgerScope: () => {
    throw new Error('Unexpected usage-ledger read in persistence test')
  },
}))

import { saveGenerationContentIfEnabled } from './generation-content.server'

const allowedPolicy: PolicyRow = {
  apiKeyIds: null,
  enabled: true,
  samplingRatePpm: 1_000_000,
}

function content() {
  return {
    apiKeyId: 'fixture-key',
    generationId: 'fixture-generation',
    input: { messages: [{ role: 'user', content: 'synthetic prompt' }] },
    output: { completion: 'synthetic answer', reasoning: null },
    userId: 'fixture-user',
    workspaceId: 'fixture-workspace',
  }
}

const networkAttempt = vi.fn(() => {
  throw new Error('Network access is forbidden in this offline test')
})
let warn: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.clearAllMocks()
  mocks.config.enabled = true
  mocks.limit.mockReset().mockResolvedValue([allowedPolicy])
  mocks.values.mockReset().mockImplementation(() => ({
    onConflictDoUpdate: mocks.onConflictDoUpdate,
  }))
  mocks.onConflictDoUpdate.mockReset().mockResolvedValue(undefined)
  vi.stubGlobal('fetch', networkAttempt)
  vi.spyOn(Socket.prototype, 'connect').mockImplementation(networkAttempt)
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
  try {
    // Also fail if production catches an attempted network operation.
    expect(networkAttempt).not.toHaveBeenCalled()
  } finally {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

function expectNoInsert() {
  expect(mocks.insert).not.toHaveBeenCalled()
  expect(mocks.values).not.toHaveBeenCalled()
  expect(mocks.onConflictDoUpdate).not.toHaveBeenCalled()
}

describe('saveGenerationContentIfEnabled offline persistence boundary', () => {
  it('stops before any database access when globally disabled', async () => {
    mocks.config.enabled = false

    expect(await saveGenerationContentIfEnabled(content())).toEqual({
      saved: false,
      reason: 'disabled',
    })
    expect(mocks.select).not.toHaveBeenCalled()
    expectNoInsert()
    expect(warn).not.toHaveBeenCalled()
  })

  it('rejects a missing workspace without database access', async () => {
    expect(await saveGenerationContentIfEnabled({
      ...content(),
      workspaceId: null,
    })).toEqual({ saved: false, reason: 'workspace_disabled' })
    expect(mocks.select).not.toHaveBeenCalled()
    expectNoInsert()
  })

  it.each([
    { name: 'disabled workspace', rows: [{ ...allowedPolicy, enabled: false }] },
    { name: 'missing workspace policy', rows: [] },
  ])('rejects $name before content validation or insert', async ({ rows }) => {
    mocks.limit.mockResolvedValueOnce(rows)
    const cycle: Record<string, unknown> = {}
    cycle.self = cycle

    expect(await saveGenerationContentIfEnabled({
      ...content(),
      input: cycle,
    })).toEqual({ saved: false, reason: 'workspace_disabled' })
    expect(mocks.from).toHaveBeenCalledExactlyOnceWith(workspace)
    expect(mocks.limit).toHaveBeenCalledExactlyOnceWith(1)
    expectNoInsert()
    expect(warn).not.toHaveBeenCalled()
  })

  it('fails closed without inserting when the workspace policy query fails', async () => {
    mocks.limit.mockRejectedValueOnce(new Error('synthetic private policy error'))

    expect(await saveGenerationContentIfEnabled(content())).toEqual({
      saved: false,
      reason: 'workspace_policy_unavailable',
    })
    expectNoInsert()
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'Failed to read workspace content-retention policy.',
    )
  })

  describe.each(['input', 'output'] as const)('%s validation', (field) => {
    it.each(['cycle', 'accessor', 'oversized'] as const)(
      'rejects %s after policy approval and before insert',
      async (kind) => {
        const getter = vi.fn(() => 'synthetic private accessor value')
        const invalid: Record<string, unknown> = {}
        if (kind === 'cycle') invalid.self = invalid
        if (kind === 'accessor') {
          Object.defineProperty(invalid, 'private', { enumerable: true, get: getter })
        }
        if (kind === 'oversized') {
          invalid.text = 'x'.repeat(
            DEFAULT_GENERATION_CONTENT_SNAPSHOT_LIMITS.maxStringLength + 1,
          )
        }

        let approvePolicy: (rows: PolicyRow[]) => void = () => {
          throw new Error('Policy query has not started')
        }
        mocks.limit.mockImplementationOnce(() => new Promise((resolve) => {
          approvePolicy = resolve
        }))
        const pending = saveGenerationContentIfEnabled({
          ...content(),
          [field]: invalid,
        })

        expect(mocks.from).toHaveBeenCalledExactlyOnceWith(workspace)
        expect(mocks.limit).toHaveBeenCalledExactlyOnceWith(1)
        expectNoInsert()
        approvePolicy([allowedPolicy])

        expect(await pending).toEqual({ saved: false, reason: 'snapshot_rejected' })
        expectNoInsert()
        expect(getter).not.toHaveBeenCalled()
        expect(warn).not.toHaveBeenCalled()
      },
    )
  })

  it('inserts detached bounded JSON and reuses it for conflict updates', async () => {
    const source = content()
    source.input.messages[0]!.content = 'é'.repeat(
      DEFAULT_GENERATION_CONTENT_SNAPSHOT_LIMITS.maxStringLength,
    )
    const expectedInput = JSON.stringify(source.input)
    const expectedOutput = JSON.stringify(source.output)
    mocks.values.mockImplementationOnce(() => {
      // Mutate caller-owned content between insert values and conflict values.
      source.input.messages[0]!.content = 'changed prompt'
      source.output.completion = 'changed answer'
      return { onConflictDoUpdate: mocks.onConflictDoUpdate }
    })

    expect(await saveGenerationContentIfEnabled(source)).toEqual({ saved: true })
    expect(mocks.from).toHaveBeenCalledExactlyOnceWith(workspace)
    expect(mocks.insert).toHaveBeenCalledExactlyOnceWith(generationContent)
    expect(mocks.values).toHaveBeenCalledOnce()
    const stored = mocks.values.mock.calls[0]![0]
    expect(stored).toEqual({
      apiKeyId: source.apiKeyId,
      expiresAt: expect.any(Date),
      generationId: source.generationId,
      inputJson: expect.any(String),
      outputJson: expect.any(String),
      userId: source.userId,
    })
    expect(JSON.parse(stored.inputJson)).toEqual(JSON.parse(expectedInput))
    expect(JSON.parse(stored.outputJson)).toEqual(JSON.parse(expectedOutput))
    for (const serialized of [stored.inputJson, stored.outputJson]) {
      expect(Buffer.byteLength(serialized, 'utf8')).toBeLessThanOrEqual(
        DEFAULT_GENERATION_CONTENT_SNAPSHOT_LIMITS.maxSerializedBytes,
      )
    }
    expect(mocks.onConflictDoUpdate).toHaveBeenCalledExactlyOnceWith({
      set: {
        expiresAt: stored.expiresAt,
        inputJson: stored.inputJson,
        outputJson: stored.outputJson,
      },
      target: generationContent.generationId,
    })
    expect(warn).not.toHaveBeenCalled()
  })

  it('returns storage_failed while keeping private database errors out of warnings', async () => {
    const privateValue = 'synthetic-private-prompt-and-output-never-log'
    const error = new DrizzleQueryError(
      'insert into generation_content values ($1, $2)',
      [privateValue, privateValue],
      Object.assign(new Error(`synthetic driver detail: ${privateValue}`), {
        code: '23505',
      }),
    )
    mocks.onConflictDoUpdate.mockRejectedValueOnce(error)

    expect(await saveGenerationContentIfEnabled({
      ...content(),
      input: { text: privateValue },
      output: { text: privateValue },
    })).toEqual({ saved: false, reason: 'storage_failed' })
    expect(mocks.insert).toHaveBeenCalledExactlyOnceWith(generationContent)
    expect(mocks.onConflictDoUpdate).toHaveBeenCalledOnce()
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'Failed to save generation content.',
      { category: 'database_error', sqlState: '23505' },
    )
    expect(warn.mock.calls[0]).not.toContain(error)
    expect(JSON.stringify(warn.mock.calls)).not.toContain(privateValue)
  })
})
