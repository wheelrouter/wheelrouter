import { inspect } from 'node:util'

import { PgDialect } from 'drizzle-orm/pg-core'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  projections: [] as Array<Record<string, unknown>>,
  results: [] as Array<Array<{ id: string; keyReference: string | null }>>,
  wheres: [] as unknown[],
}))

const db = {
  select: vi.fn((projection: Record<string, unknown>) => {
    state.projections.push(projection)
    const query = {
      from: vi.fn(() => query),
      where: vi.fn((where: unknown) => {
        state.wheres.push(where)
        return Promise.resolve(state.results.shift() ?? [])
      }),
    }
    return query
  }),
}

vi.mock('#/db', () => ({ db }))

const {
  PROVIDER_CHANNEL_KEY_REFERENCE_ID_LIMIT,
  loadProviderChannelKeyReferences,
} = await import('./provider-channel-key-reference-loader.server')

beforeEach(() => {
  vi.clearAllMocks()
  state.projections = []
  state.results = []
  state.wheres = []
})

describe('provider channel private key-reference loader', () => {
  it('deduplicates explicit ids and selects only active channel reference fields', async () => {
    state.results.push([
      { id: 'openai-primary', keyReference: 'env:OPENAI_CHANNEL_KEY' },
      { id: 'anthropic.secondary', keyReference: 'secret/providers/anthropic' },
    ])

    const references = await loadProviderChannelKeyReferences([
      'openai-primary',
      'anthropic.secondary',
      'openai-primary',
    ])

    expect(Object.keys(state.projections[0] ?? {})).toEqual(['id', 'keyReference'])
    const where = new PgDialect().sqlToQuery(state.wheres[0] as never)
    expect(where.params).toEqual([
      'openai-primary',
      'anthropic.secondary',
      'enabled',
      'degraded',
    ])
    expect(references['openai-primary']).toBe('env:OPENAI_CHANNEL_KEY')
    expect(references['anthropic.secondary']).toBe('secret/providers/anthropic')
  })

  it('keeps the map and reference properties out of enumeration and serialization', async () => {
    state.results.push([{ id: 'openai-primary', keyReference: 'env:PRIVATE_CHANNEL_KEY' }])
    const references = await loadProviderChannelKeyReferences(['openai-primary'])

    expect(references['openai-primary']).toBe('env:PRIVATE_CHANNEL_KEY')
    expect(Object.keys(references)).toEqual([])
    expect({ ...references }).toEqual({})
    expect(JSON.stringify(references)).toBe('{}')
    expect(inspect(references)).not.toContain('PRIVATE_CHANNEL_KEY')
    expect(Object.isFrozen(references)).toBe(true)
  })

  it('omits missing, empty, malformed, and unrequested references', async () => {
    state.results.push([
      { id: 'missing', keyReference: null },
      { id: 'empty', keyReference: '' },
      { id: 'raw', keyReference: 'sk-secret' },
      { id: 'traversal', keyReference: 'secret/providers/../admin' },
      { id: 'unrequested', keyReference: 'env:SHOULD_NOT_ESCAPE' },
      { id: 'valid', keyReference: 'env:VALID_KEY' },
    ])
    const references = await loadProviderChannelKeyReferences([
      'missing', 'empty', 'raw', 'traversal', 'valid',
    ])

    expect(references.valid).toBe('env:VALID_KEY')
    expect(references.missing).toBeUndefined()
    expect(references.empty).toBeUndefined()
    expect(references.raw).toBeUndefined()
    expect(references.traversal).toBeUndefined()
    expect(references.unrequested).toBeUndefined()
  })

  it.each([
    null,
    [],
    [' spaced '],
    ['slash/not-allowed'],
    ['x'.repeat(161)],
    Array.from({ length: PROVIDER_CHANNEL_KEY_REFERENCE_ID_LIMIT + 1 }, (_, index) => `channel-${index}`),
  ])('rejects malformed or over-limit input without querying storage', async input => {
    await expect(loadProviderChannelKeyReferences(input)).resolves.toEqual({})
    expect(db.select).not.toHaveBeenCalled()
  })

  it('returns a safe empty map and emits only a fixed warning on database failure', async () => {
    const sensitiveError = 'postgres://user:secret@private.example/provider'
    db.select.mockImplementationOnce(() => { throw new Error(sensitiveError) })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    const references = await loadProviderChannelKeyReferences(['openai-primary'])

    expect(references['openai-primary']).toBeUndefined()
    expect(JSON.stringify(references)).toBe('{}')
    expect(warn).toHaveBeenCalledWith(
      'Provider channel key-reference lookup failed; skipping private configuration.',
    )
    expect(JSON.stringify(warn.mock.calls)).not.toContain(sensitiveError)
    warn.mockRestore()
  })
})
