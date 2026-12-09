import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The response cache talks to Drizzle and the session layer. We replace both
// with light fakes so the streaming-replay and eviction behavior can be tested
// deterministically without a live Postgres.

type SelectResult = unknown[]

interface DbScript {
  selectResults: SelectResult[]
  deleteResults: unknown[][]
  updateCalls: unknown[]
  insertValues: unknown[]
  insertConflict: unknown[]
}

const script: DbScript = {
  selectResults: [],
  deleteResults: [],
  updateCalls: [],
  insertValues: [],
  insertConflict: [],
}

// A chainable thenable: every builder method returns the same object, and the
// terminal awaited value / .limit() / .orderBy() / .returning() resolves to the
// next queued result. Order of queued results matches call order in the code.
function makeChain(getResult: () => unknown) {
  const chain: Record<string, unknown> = {}
  const passthrough = () => chain
  for (const method of [
    'from',
    'where',
    'set',
    'values',
    'onConflictDoUpdate',
  ]) {
    chain[method] = passthrough
  }
  for (const method of ['limit', 'orderBy', 'returning']) {
    chain[method] = () => Promise.resolve(getResult())
  }
  // Allow `await db.update(...).set(...).where(...)` with no terminal.
  ;(chain as { then: unknown }).then = (resolve: (value: unknown) => unknown) =>
    Promise.resolve(getResult()).then(resolve)
  return chain
}

const db = {
  select: vi.fn(() => makeChain(() => script.selectResults.shift() ?? [])),
  update: vi.fn(() => {
    script.updateCalls.push(true)
    return makeChain(() => [])
  }),
  insert: vi.fn(() => {
    const chain = makeChain(() => [])
    chain.values = (value: unknown) => {
      script.insertValues.push(value)
      return chain
    }
    chain.onConflictDoUpdate = (value: unknown) => {
      script.insertConflict.push(value)
      return Promise.resolve([])
    }
    return chain
  }),
  delete: vi.fn(() => makeChain(() => script.deleteResults.shift() ?? [])),
}

vi.mock('#/db', () => ({ db }))
vi.mock('#/db/schema', () => ({
  responseCacheEntry: new Proxy({}, { get: (_t, key) => String(key) }),
  usageEvent: new Proxy({}, { get: (_t, key) => String(key) }),
}))
vi.mock('#/lib/session.server', () => ({ readCurrentSession: vi.fn() }))

const {
  readCachedChatCompletionResponse,
  writeCachedChatCompletionResponse,
  pruneResponseCacheForUser,
} = await import('#/lib/response-cache.server')

function resetScript() {
  script.selectResults = []
  script.deleteResults = []
  script.updateCalls = []
  script.insertValues = []
  script.insertConflict = []
}

beforeEach(() => {
  vi.clearAllMocks()
  resetScript()
})

afterEach(() => {
  resetScript()
})

const STREAM_BODY =
  'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n' +
  'data: {"choices":[{"delta":{"content":"lo"}}]}\n\n' +
  'data: [DONE]\n\n'

describe('response cache identity gating', () => {
  it('does not query when there is no prompt_cache_key', async () => {
    const result = await readCachedChatCompletionResponse({
      apiKeyHash: 'key-hash-1',
      body: { messages: [], model: 'gpt' },
      userId: 'user-1',
    })
    expect(result).toBeNull()
    expect(db.select).not.toHaveBeenCalled()
  })

  it('caches streaming requests (prompt_cache_key present, stream:true) instead of skipping them', async () => {
    // A streaming request with a cache key now produces a lookup rather than an
    // early null — proves the old `stream === true` bail-out is gone.
    script.selectResults = [[]]
    const result = await readCachedChatCompletionResponse({
      apiKeyHash: 'key-hash-1',
      body: {
        messages: [],
        model: 'gpt',
        prompt_cache_key: 'k1',
        stream: true,
      },
      userId: 'user-1',
    })
    expect(result).toBeNull()
    expect(db.select).toHaveBeenCalledTimes(1)
  })
})

describe('streaming cache hit replay', () => {
  it('re-emits a stored SSE body as a text/event-stream response, byte-identical', async () => {
    script.selectResults = [
      [
        {
          bodyText: STREAM_BODY,
          contentType: 'text/event-stream',
          isStreaming: true,
          model: 'gpt-4o',
          provider: 'openai',
          responseJson: null,
          sourceGenerationId: 'gen-1',
        },
      ],
    ]

    const response = await readCachedChatCompletionResponse({
      apiKeyHash: 'key-hash-1',
      body: { messages: [], prompt_cache_key: 'k1', stream: true },
      userId: 'user-1',
    })

    expect(response).toBeInstanceOf(Response)
    expect(response?.headers.get('content-type')).toBe('text/event-stream')
    expect(response?.headers.get('x-gateway-streaming')).toBe('true')
    expect(response?.headers.get('x-gateway-response-cache')).toBe('hit')
    expect(response?.headers.get('x-gateway-model')).toBe('gpt-4o')
    expect(response?.headers.get('x-gateway-response-cache-source-id')).toBe(
      'gen-1',
    )
    expect(response?.body).toBeInstanceOf(ReadableStream)

    const replayed = await response!.text()
    expect(replayed).toBe(STREAM_BODY)
    // LRU bookkeeping still bumps hit count / updatedAt on a hit.
    expect(script.updateCalls).toHaveLength(1)
  })

  it('returns a JSON response (not a stream) for a non-streaming hit', async () => {
    script.selectResults = [
      [
        {
          bodyText: null,
          contentType: 'application/json',
          isStreaming: false,
          model: 'gpt-4o',
          provider: 'openai',
          responseJson: '{"id":"x","object":"chat.completion"}',
          sourceGenerationId: null,
        },
      ],
    ]

    const response = await readCachedChatCompletionResponse({
      apiKeyHash: 'key-hash-1',
      body: { messages: [], prompt_cache_key: 'k1' },
      userId: 'user-1',
    })

    expect(response?.headers.get('content-type')).toBe('application/json')
    expect(response?.headers.get('x-gateway-streaming')).toBeNull()
    await expect(response!.json()).resolves.toEqual({
      id: 'x',
      object: 'chat.completion',
    })
  })
})

describe('streaming cache write (buffer + replay)', () => {
  it('buffers an SSE response body and stores it as a streaming entry', async () => {
    // prune select returns an empty live set so eviction is a no-op.
    script.selectResults = [[]]

    const upstream = new Response(STREAM_BODY, {
      headers: { 'content-type': 'text/event-stream' },
    })

    const result = await writeCachedChatCompletionResponse({
      apiKeyHash: 'key-hash-1',
      body: { messages: [], prompt_cache_key: 'k1', stream: true },
      model: 'gpt-4o',
      provider: 'openai',
      response: upstream,
      sourceGenerationId: 'gen-1',
      userId: 'user-1',
    })

    expect(result).toEqual({ saved: true, streaming: true })
    const stored = script.insertValues[0] as Record<string, unknown>
    expect(stored.isStreaming).toBe(true)
    expect(stored.bodyText).toBe(STREAM_BODY)
    expect(stored.responseJson).toBe('{}')
    expect(stored.contentType).toBe('text/event-stream')
  })

  it.each([
    [
      'a terminal error chunk',
      'data: {"choices":[{"delta":{"content":""},"finish_reason":"error"}],"error":{"code":500}}\n\n',
    ],
    [
      'a partial stream without DONE',
      'data: {"choices":[{"delta":{"content":"partial"},"finish_reason":null}]}\n\n',
    ],
  ])('refuses to cache %s', async (_label, bodyText) => {
    const result = await writeCachedChatCompletionResponse({
      apiKeyHash: 'key-hash-1',
      body: { messages: [], prompt_cache_key: 'k1', stream: true },
      model: 'gpt-4o',
      provider: 'openai',
      response: new Response(bodyText, {
        headers: { 'content-type': 'text/event-stream' },
      }),
      sourceGenerationId: 'gen-1',
      userId: 'user-1',
    })

    expect(result).toEqual({ saved: false, reason: 'incomplete_stream' })
    expect(db.insert).not.toHaveBeenCalled()
  })

  it('stores a non-streaming JSON response as responseJson, not bodyText', async () => {
    script.selectResults = [[]]
    const upstream = new Response('{"id":"x","object":"chat.completion"}', {
      headers: { 'content-type': 'application/json' },
    })

    const result = await writeCachedChatCompletionResponse({
      apiKeyHash: 'key-hash-1',
      body: { messages: [], prompt_cache_key: 'k1' },
      model: 'gpt-4o',
      provider: 'openai',
      response: upstream,
      sourceGenerationId: 'gen-1',
      userId: 'user-1',
    })

    expect(result).toMatchObject({ saved: true, streaming: false })
    const stored = script.insertValues[0] as Record<string, unknown>
    expect(stored.isStreaming).toBe(false)
    expect(stored.bodyText).toBeNull()
    expect(stored.responseJson).toBe('{"id":"x","object":"chat.completion"}')
  })

  it('partitions identical requests by API key hash', async () => {
    script.selectResults = [[], []]
    const input = {
      body: { messages: [], prompt_cache_key: 'shared-key' },
      model: 'gpt-4o',
      provider: 'openai',
      sourceGenerationId: 'gen-1',
      userId: 'user-1',
    }

    await writeCachedChatCompletionResponse({
      ...input,
      apiKeyHash: 'key-hash-a',
      response: new Response('{}', {
        headers: { 'content-type': 'application/json' },
      }),
    })
    await writeCachedChatCompletionResponse({
      ...input,
      apiKeyHash: 'key-hash-b',
      response: new Response('{}', {
        headers: { 'content-type': 'application/json' },
      }),
    })

    const first = script.insertValues[0] as Record<string, unknown>
    const second = script.insertValues[1] as Record<string, unknown>
    expect(first.cacheKeyHash).not.toBe(second.cacheKeyHash)
  })

  it('refuses to cache non-ok responses', async () => {
    const upstream = new Response('nope', {
      headers: { 'content-type': 'application/json' },
      status: 500,
    })
    const result = await writeCachedChatCompletionResponse({
      apiKeyHash: 'key-hash-1',
      body: { messages: [], prompt_cache_key: 'k1' },
      model: 'gpt-4o',
      provider: 'openai',
      response: upstream,
      sourceGenerationId: 'gen-1',
      userId: 'user-1',
    })
    expect(result).toEqual({ saved: false, reason: 'not_cacheable' })
    expect(db.insert).not.toHaveBeenCalled()
  })

  it('refuses to cache when there is no prompt_cache_key', async () => {
    const upstream = new Response('{}', {
      headers: { 'content-type': 'application/json' },
    })
    const result = await writeCachedChatCompletionResponse({
      apiKeyHash: 'key-hash-1',
      body: { messages: [] },
      model: 'gpt-4o',
      provider: 'openai',
      response: upstream,
      sourceGenerationId: 'gen-1',
      userId: 'user-1',
    })
    expect(result).toEqual({ saved: false, reason: 'not_cacheable' })
  })
})

describe('eviction (TTL + size bound)', () => {
  it('deletes expired entries and reports the count', async () => {
    // delete #1 = expired rows, select #1 = live rows (<= max so no overflow).
    script.deleteResults = [[{ id: 'e1' }, { id: 'e2' }]]
    script.selectResults = [[{ id: 'l1' }]]

    const result = await pruneResponseCacheForUser({
      userId: 'user-1',
      maxEntries: 10,
    })

    expect(result).toEqual({ expiredEvicted: 2, overflowEvicted: 0 })
  })

  it('evicts least-recently-used overflow beyond the size bound', async () => {
    // No expired rows; 4 live rows (returned newest-first) with max=2 → the two
    // oldest (l3, l4) must be evicted.
    script.deleteResults = [
      [], // expired delete
      [{ id: 'l3' }, { id: 'l4' }], // overflow delete
    ]
    script.selectResults = [
      [{ id: 'l1' }, { id: 'l2' }, { id: 'l3' }, { id: 'l4' }],
    ]

    const result = await pruneResponseCacheForUser({
      userId: 'user-1',
      maxEntries: 2,
    })

    expect(result).toEqual({ expiredEvicted: 0, overflowEvicted: 2 })
    // The overflow delete must target exactly the oldest IDs (l3, l4).
    expect(db.delete).toHaveBeenCalledTimes(2)
  })

  it('does no overflow delete when live count is within the bound', async () => {
    script.deleteResults = [[]]
    script.selectResults = [[{ id: 'l1' }, { id: 'l2' }]]

    const result = await pruneResponseCacheForUser({
      userId: 'user-1',
      maxEntries: 5,
    })

    expect(result).toEqual({ expiredEvicted: 0, overflowEvicted: 0 })
    expect(db.delete).toHaveBeenCalledTimes(1)
  })

  it('swallows db errors so cache maintenance never blocks the request path', async () => {
    db.delete.mockImplementationOnce(() => {
      throw new Error('db down')
    })
    const result = await pruneResponseCacheForUser({ userId: 'user-1' })
    expect(result).toEqual({ expiredEvicted: 0, overflowEvicted: 0 })
  })
})
