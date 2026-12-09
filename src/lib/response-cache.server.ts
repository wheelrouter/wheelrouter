import { createHash, randomUUID } from 'node:crypto'

import { and, eq, gt, gte, inArray, lt, sql } from 'drizzle-orm'

import { safeDatabaseError } from '#/lib/safe-database-error'
import { db } from '#/db'
import { responseCacheEntry, usageEvent } from '#/db/schema'
import { readCurrentSession } from '#/lib/session.server'
import { currentUsageLedgerScope } from '#/lib/usage-ledger-scope.server'

type CacheableChatBody = Record<string, unknown>

const DEFAULT_TTL_SECONDS = 5 * 60
const MAX_TTL_SECONDS = 24 * 60 * 60

// Eviction bounds. The cache is best-effort and provider-neutral: we never let a
// single user's entries grow without limit, and we drop expired rows eagerly so
// the table stays small. These are deliberately conservative defaults; callers
// can override the per-user bound for tests via `pruneResponseCacheForUser`.
const DEFAULT_MAX_ENTRIES_PER_USER = 500
const STREAMING_CONTENT_TYPE = 'text/event-stream'

export async function readCachedChatCompletionResponse(input: {
  apiKeyHash: string
  body: CacheableChatBody
  userId: string
}) {
  const cacheIdentity = buildResponseCacheIdentity(input)

  if (!cacheIdentity) {
    return null
  }

  const [row] = await db
    .select({
      bodyText: responseCacheEntry.bodyText,
      contentType: responseCacheEntry.contentType,
      isStreaming: responseCacheEntry.isStreaming,
      model: responseCacheEntry.model,
      provider: responseCacheEntry.provider,
      responseJson: responseCacheEntry.responseJson,
      sourceGenerationId: responseCacheEntry.sourceGenerationId,
    })
    .from(responseCacheEntry)
    .where(
      and(
        eq(responseCacheEntry.cacheKeyHash, cacheIdentity.cacheKeyHash),
        eq(responseCacheEntry.userId, input.userId),
        gt(responseCacheEntry.expiresAt, new Date()),
      ),
    )
    .limit(1)

  if (!row) {
    return null
  }

  // LRU bookkeeping: a hit refreshes `updatedAt` so the per-user size-bound
  // eviction drops genuinely cold entries first.
  await db
    .update(responseCacheEntry)
    .set({
      hitCount: sql`${responseCacheEntry.hitCount} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(responseCacheEntry.cacheKeyHash, cacheIdentity.cacheKeyHash))

  const sourceHeaders: Record<string, string> = row.sourceGenerationId
    ? { 'x-gateway-response-cache-source-id': row.sourceGenerationId }
    : {}

  if (row.isStreaming) {
    return buildStreamingCacheHitResponse({
      bodyText: row.bodyText ?? '',
      contentType: row.contentType ?? STREAMING_CONTENT_TYPE,
      model: row.model,
      provider: row.provider,
      sourceHeaders,
    })
  }

  return new Response(row.responseJson ?? '', {
    headers: {
      'content-type': 'application/json',
      'x-gateway-model': row.model,
      'x-gateway-provider': row.provider,
      'x-gateway-response-cache': 'hit',
      ...sourceHeaders,
    },
    status: 200,
  })
}

export async function writeCachedChatCompletionResponse(input: {
  apiKeyHash: string
  body: CacheableChatBody
  model: string
  provider: string
  response: Response
  sourceGenerationId: string
  userId: string
}) {
  const cacheIdentity = buildResponseCacheIdentity(input)

  if (!cacheIdentity || !input.response.ok) {
    return { saved: false as const, reason: 'not_cacheable' as const }
  }

  const contentType = input.response.headers.get('content-type') ?? ''
  const isStreaming = contentType.toLowerCase().includes(STREAMING_CONTENT_TYPE)

  if (!isStreaming && !contentType.includes('application/json')) {
    return { saved: false as const, reason: 'not_json' as const }
  }

  try {
    const expiresAt = new Date(Date.now() + cacheIdentity.ttlSeconds * 1000)

    // Buffer the body. For JSON we round-trip through JSON.stringify to drop
    // any non-deterministic whitespace; for streams we keep the assembled SSE
    // text verbatim so a hit replays byte-identical frames to SDK clients.
    // Callers pass a dedicated response clone. Consume that branch directly:
    // cloning it again would leave an unread tee branch that can stall a live
    // SSE cache write indefinitely under backpressure.
    const bodyText = isStreaming ? await input.response.text() : null
    if (isStreaming && !isCompleteSuccessfulSse(bodyText ?? '')) {
      return { saved: false as const, reason: 'incomplete_stream' as const }
    }
    // The existing column is NOT NULL. Streaming rows keep their payload in
    // bodyText and use an inert JSON object here for schema compatibility.
    const responseJson = isStreaming
      ? '{}'
      : JSON.stringify(await input.response.clone().json())

    await db
      .insert(responseCacheEntry)
      .values({
        bodyText,
        cacheKeyHash: cacheIdentity.cacheKeyHash,
        contentType: isStreaming ? STREAMING_CONTENT_TYPE : 'application/json',
        expiresAt,
        id: randomUUID(),
        isStreaming,
        model: input.model,
        promptCacheKey: cacheIdentity.promptCacheKey,
        provider: input.provider,
        responseJson,
        sourceGenerationId: input.sourceGenerationId,
        updatedAt: new Date(),
        userId: input.userId,
      })
      .onConflictDoUpdate({
        set: {
          bodyText,
          contentType: isStreaming
            ? STREAMING_CONTENT_TYPE
            : 'application/json',
          expiresAt,
          isStreaming,
          model: input.model,
          provider: input.provider,
          responseJson,
          sourceGenerationId: input.sourceGenerationId,
          updatedAt: new Date(),
        },
        target: responseCacheEntry.cacheKeyHash,
      })

    // Eviction runs after a successful write so the table stays bounded even if
    // no read ever expires the rows. It is best-effort and must not surface to
    // the caller.
    await pruneResponseCacheForUser({ userId: input.userId })

    return { saved: true as const, streaming: isStreaming }
  } catch (error) {
    // Cache storage sits off the critical path: callers should still receive the
    // provider response even if JSON parsing or persistence fails.
    console.warn('Failed to store chat completion response cache entry.', safeDatabaseError(error))
    return { saved: false as const, reason: 'storage_failed' as const }
  }
}

function isCompleteSuccessfulSse(bodyText: string) {
  let sawDone = false
  for (const line of bodyText.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue
    const payload = line.slice('data:'.length).trim()
    if (payload === '[DONE]') {
      sawDone = true
      continue
    }
    if (!payload) continue
    try {
      const event = JSON.parse(payload) as Record<string, unknown>
      if (event.error) return false
      const choices = Array.isArray(event.choices) ? event.choices : []
      if (
        choices.some(
          (choice) =>
            choice &&
            typeof choice === 'object' &&
            !Array.isArray(choice) &&
            (choice as Record<string, unknown>).finish_reason === 'error',
        )
      ) {
        return false
      }
    } catch {
      // Unknown diagnostics do not make a completed stream cacheable or not.
    }
  }
  return sawDone
}

/**
 * Eviction: TTL + size bound. Deletes expired entries for the user, then enforces
 * a per-user maximum number of live entries by evicting the least-recently-used
 * rows (oldest `updatedAt`). Provider-neutral and best-effort; failures are
 * swallowed so the gateway request path is never blocked by cache maintenance.
 */
export async function pruneResponseCacheForUser(input: {
  userId: string
  maxEntries?: number
  now?: Date
}) {
  const now = input.now ?? new Date()
  const maxEntries = input.maxEntries ?? DEFAULT_MAX_ENTRIES_PER_USER

  let expiredEvicted = 0
  let overflowEvicted = 0

  try {
    const expired = await db
      .delete(responseCacheEntry)
      .where(
        and(
          eq(responseCacheEntry.userId, input.userId),
          lt(responseCacheEntry.expiresAt, now),
        ),
      )
      .returning({ id: responseCacheEntry.id })
    expiredEvicted = expired.length

    // Size bound: keep the `maxEntries` most-recently-used live rows; evict the
    // rest. Done as select-then-delete so it works on Postgres without a
    // correlated DELETE ... LIMIT (unsupported).
    const live = await db
      .select({ id: responseCacheEntry.id })
      .from(responseCacheEntry)
      .where(eq(responseCacheEntry.userId, input.userId))
      .orderBy(sql`${responseCacheEntry.updatedAt} desc`)

    if (live.length > maxEntries) {
      const overflowIds = live.slice(maxEntries).map((row) => row.id)
      const overflow = await db
        .delete(responseCacheEntry)
        .where(inArray(responseCacheEntry.id, overflowIds))
        .returning({ id: responseCacheEntry.id })
      overflowEvicted = overflow.length
    }
  } catch (error) {
    console.warn('Failed to prune response cache entries.', safeDatabaseError(error))
  }

  return { expiredEvicted, overflowEvicted }
}

function buildStreamingCacheHitResponse(input: {
  bodyText: string
  contentType: string
  model: string
  provider: string
  sourceHeaders: Record<string, string>
}) {
  // Re-emit the cached SSE body as a real stream so SDK clients that requested
  // `stream: true` keep receiving an event-stream content-type and a readable
  // body, identical in shape to a live provider response.
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(input.bodyText))
      controller.close()
    },
  })

  return new Response(stream, {
    headers: {
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'content-type': input.contentType,
      'x-accel-buffering': 'no',
      'x-gateway-model': input.model,
      'x-gateway-provider': input.provider,
      'x-gateway-response-cache': 'hit',
      'x-gateway-streaming': 'true',
      ...input.sourceHeaders,
    },
    status: 200,
  })
}

export async function getResponseCacheAnalyticsForCurrentUser() {
  const session = await readCurrentSession()

  if (!session) {
    throw new Response('Unauthorized', { status: 401 })
  }

  const since = new Date()
  since.setDate(since.getDate() - 30)

  const [usageSummary] = await db
    .select({
      cacheHits: sql<number>`count(*) filter (where ${usageEvent.responseCacheSourceId} is not null)::int`,
      cachedTokens: sql<number>`coalesce(sum(${usageEvent.cachedTokens}), 0)::int`,
      savingsMicroUsd: sql<number>`coalesce(sum(${usageEvent.cacheDiscountMicroUsd}), 0)::int`,
    })
    .from(usageEvent)
    .where(
      and(
        eq(usageEvent.userId, session.user.id),
        currentUsageLedgerScope(),
        gte(usageEvent.createdAt, since),
      ),
    )

  const [entrySummary] = await db
    .select({
      activeEntries: sql<number>`count(*) filter (where ${responseCacheEntry.expiresAt} > now())::int`,
      storedEntries: sql<number>`count(*)::int`,
      totalStoredHits: sql<number>`coalesce(sum(${responseCacheEntry.hitCount}), 0)::int`,
    })
    .from(responseCacheEntry)
    .where(eq(responseCacheEntry.userId, session.user.id))

  return {
    activeEntries: entrySummary?.activeEntries ?? 0,
    cacheHits30d: usageSummary?.cacheHits ?? 0,
    cachedTokens30d: usageSummary?.cachedTokens ?? 0,
    savingsMicroUsd30d: usageSummary?.savingsMicroUsd ?? 0,
    storedEntries: entrySummary?.storedEntries ?? 0,
    totalStoredHits: entrySummary?.totalStoredHits ?? 0,
  }
}

export async function getResponseCacheAnalyticsForApiKey(input: {
  apiKeyId: string
  userId: string
}) {
  const since = new Date()
  since.setDate(since.getDate() - 30)

  const [usageSummary] = await db
    .select({
      cacheHits: sql<number>`count(*) filter (where ${usageEvent.responseCacheSourceId} is not null)::int`,
      cachedTokens: sql<number>`coalesce(sum(${usageEvent.cachedTokens}), 0)::int`,
      cacheWriteTokens: sql<number>`coalesce(sum(${usageEvent.cacheWriteTokens}), 0)::int`,
      requests: sql<number>`count(*)::int`,
      savingsMicroUsd: sql<number>`coalesce(sum(${usageEvent.cacheDiscountMicroUsd}), 0)::int`,
    })
    .from(usageEvent)
    .where(
      and(
        eq(usageEvent.apiKeyId, input.apiKeyId),
        eq(usageEvent.userId, input.userId),
        currentUsageLedgerScope(),
        gte(usageEvent.createdAt, since),
      ),
    )

  const [entrySummary] = await db
    .select({
      activeEntries: sql<number>`count(*) filter (where ${responseCacheEntry.expiresAt} > now())::int`,
      storedEntries: sql<number>`count(*)::int`,
      totalStoredHits: sql<number>`coalesce(sum(${responseCacheEntry.hitCount}), 0)::int`,
    })
    .from(responseCacheEntry)
    .where(eq(responseCacheEntry.userId, input.userId))

  return {
    object: 'response_cache.analytics',
    active_entries: entrySummary?.activeEntries ?? 0,
    cache_hits_30d: usageSummary?.cacheHits ?? 0,
    cache_hit_rate_30d: ratio(
      usageSummary?.cacheHits ?? 0,
      usageSummary?.requests ?? 0,
    ),
    cache_write_tokens_30d: usageSummary?.cacheWriteTokens ?? 0,
    cached_tokens_30d: usageSummary?.cachedTokens ?? 0,
    requests_30d: usageSummary?.requests ?? 0,
    savings_30d: microUsdToUsd(usageSummary?.savingsMicroUsd ?? 0),
    savings_micro_usd_30d: usageSummary?.savingsMicroUsd ?? 0,
    stored_entries: entrySummary?.storedEntries ?? 0,
    total_stored_hits: entrySummary?.totalStoredHits ?? 0,
  }
}

export async function handleResponseCacheAnalyticsRequest(request: Request) {
  const { authenticateApiRequest } = await import('#/lib/openai-compatible')
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  return Response.json(
    await getResponseCacheAnalyticsForApiKey({
      apiKeyId: authResult.apiKeyId,
      userId: authResult.userId,
    }),
  )
}

function buildResponseCacheIdentity(input: {
  apiKeyHash: string
  body: CacheableChatBody
  userId: string
}) {
  const promptCacheKey =
    typeof input.body.prompt_cache_key === 'string'
      ? input.body.prompt_cache_key.trim()
      : ''

  if (!promptCacheKey) {
    return null
  }

  const ttlSeconds = readCacheTtlSeconds(input.body.cache_control)
  // The full body (including `stream`) is part of the hash, so a streaming and a
  // non-streaming request for the same prompt map to distinct entries and never
  // cross-contaminate replay shape.
  const cacheKeyHash = createHash('sha256')
    .update(
      stableStringify({
        api_key_hash: input.apiKeyHash,
        body: input.body,
        prompt_cache_key: promptCacheKey,
        user_id: input.userId,
      }),
    )
    .digest('hex')

  return { cacheKeyHash, promptCacheKey, ttlSeconds }
}

function readCacheTtlSeconds(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return DEFAULT_TTL_SECONDS
  }

  const ttl = (input as Record<string, unknown>).ttl

  if (typeof ttl !== 'string') {
    return DEFAULT_TTL_SECONDS
  }

  const match = ttl.trim().match(/^(\d+)(s|m|h)$/i)

  if (!match) {
    return DEFAULT_TTL_SECONDS
  }

  const amount = Number(match[1])
  const unit = match[2]?.toLowerCase()
  const seconds =
    unit === 'h' ? amount * 3600 : unit === 'm' ? amount * 60 : amount

  return Number.isFinite(seconds)
    ? Math.min(Math.max(1, seconds), MAX_TTL_SECONDS)
    : DEFAULT_TTL_SECONDS
}

function stableStringify(input: unknown): string {
  if (Array.isArray(input)) {
    return `[${input.map((item) => stableStringify(item)).join(',')}]`
  }

  if (input && typeof input === 'object') {
    return `{${Object.entries(input as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => `${JSON.stringify(key)}:${stableStringify(value)}`)
      .join(',')}}`
  }

  return JSON.stringify(input)
}

function microUsdToUsd(input: number) {
  return input / 1_000_000
}

function ratio(numerator: number, denominator: number) {
  return denominator > 0 ? numerator / denominator : 0
}
