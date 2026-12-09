import { describe, expect, it } from 'vitest'

import { applyLimitHeaders, formatGenerationMetadata } from '#/lib/usage.server'

describe('rate limit response headers', () => {
  it('adds Retry-After only when the request rate limit is exhausted', () => {
    const exhausted = Response.json({})
    applyLimitHeaders(exhausted, {
      quota: null,
      rateLimit: {
        allowed: false,
        limit: 20,
        remaining: 0,
        requestsInWindow: 20,
        resetSeconds: 60,
        windowSeconds: 60,
      },
    })

    expect(exhausted.headers.get('retry-after')).toBe('60')

    const allowed = Response.json({})
    applyLimitHeaders(allowed, {
      quota: null,
      rateLimit: {
        allowed: true,
        limit: 20,
        remaining: 19,
        requestsInWindow: 1,
        resetSeconds: 60,
        windowSeconds: 60,
      },
    })

    expect(allowed.headers.has('retry-after')).toBe(false)
  })
})

describe('generation metadata formatting', () => {
  it('returns OpenRouter-style generation metadata without prompt bodies', () => {
    const createdAt = new Date('2026-05-25T10:00:00.000Z')
    const generation = formatGenerationMetadata({
      id: 'usage_123',
      appId: 'app_123',
      appCategories: JSON.stringify(['productivity', 'research']),
      appTitle: 'Docs Console',
      appUrl: 'https://example.com',
      apiKeyHash: 'hash_123',
      apiKeyId: 'internal_uuid',
      apiType: 'completions',
      cacheDiscountMicroUsd: 25,
      cacheWriteTokens: 8,
      cachedTokens: 12,
      completionTokens: 120,
      costMicroUsd: 456,
      createdAt,
      errorMessage: null,
      finishReason: 'stop',
      latencyMs: 890,
      model: 'openai/gpt-4.1-mini',
      promptTokens: 300,
      provider: 'openai',
      providerRequestId: 'req_123',
      routeAttempts: JSON.stringify([
        {
          isByok: true,
          latencyMs: 321,
          model: 'anthropic/claude-sonnet-4',
          provider: 'anthropic',
          reason: 'upstream_error',
          status: 529,
          upstreamId: 'req_anthropic_attempt',
        },
        {
          model: 'openai/gpt-4.1-mini',
          provider: 'openai',
          reason: 'selected',
          status: 200,
        },
      ]),
      responseCacheSourceId: 'usage_source_123',
      byokCredentialId: 'cred_123',
      isByok: true,
      generationName: 'checkout answer',
      parentSpanId: 'span_parent',
      sessionId: 'sess_123',
      spanName: 'chat.completions',
      statusCode: '200',
      streamed: false,
      traceId: 'trace_123',
      traceName: 'checkout flow',
      totalTokens: 420,
    })

    expect(generation.data).toMatchObject({
      id: 'usage_123',
      api_key_id: 'hash_123',
      upstream_id: 'req_123',
      provider_name: 'openai',
      total_cost: 0.000456,
      tokens_prompt: 300,
      tokens_completion: 120,
      tokens_total: 420,
      native_tokens_total: 420,
      native_tokens_cached: 12,
      native_tokens_cache_write: 8,
      cache_discount_micro_usd: 25,
      cancelled: false,
      finish_reason: 'stop',
      api_type: 'completions',
      cache_discount: 0.000025,
      data_region: null,
      generation_time: 890,
      byok_credential_id: 'cred_123',
      is_byok: true,
      latency: 890,
      latency_seconds: 0.89,
      num_media_prompt: 0,
      origin: 'https://example.com',
      app_categories: ['productivity', 'research'],
      parent_span_id: 'span_parent',
      provider_responses: [
        {
          is_byok: true,
          latency: 321,
          model_permaslug: 'anthropic/claude-sonnet-4',
          provider_name: 'anthropic',
          status: 529,
          upstream_id: 'req_anthropic_attempt',
        },
        {
          model_permaslug: 'openai/gpt-4.1-mini',
          provider_name: 'openai',
          status: 200,
        },
      ],
      route_attempts: [
        {
          isByok: true,
          latencyMs: 321,
          model: 'anthropic/claude-sonnet-4',
          provider: 'anthropic',
          reason: 'upstream_error',
          status: 529,
          upstreamId: 'req_anthropic_attempt',
        },
        {
          model: 'openai/gpt-4.1-mini',
          provider: 'openai',
          reason: 'selected',
          status: 200,
        },
      ],
      response_cache_source_id: 'usage_source_123',
      router: null,
      session_id: 'sess_123',
      span_name: 'chat.completions',
      status: 'success',
      streamed: false,
      trace_id: 'trace_123',
      trace_name: 'checkout flow',
      usage: 0.000456,
    })
    expect(generation.data).not.toHaveProperty('prompt')
    expect(generation.data).not.toHaveProperty('completion')
    expect(JSON.stringify(generation)).not.toContain('internal_uuid')
  })

  it('preserves non-chat api type for embeddings usage', () => {
    const generation = formatGenerationMetadata({
      id: 'usage_embedding_123',
      appId: null,
      appCategories: null,
      appTitle: null,
      appUrl: null,
      apiType: 'embeddings',
      cacheDiscountMicroUsd: 0,
      cacheWriteTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      costMicroUsd: 12,
      createdAt: new Date('2026-05-25T10:00:00.000Z'),
      errorMessage: null,
      finishReason: null,
      latencyMs: 30,
      model: 'openai/text-embedding-3-small',
      promptTokens: 42,
      provider: 'openai',
      providerRequestId: 'req_embedding_123',
      responseCacheSourceId: null,
      byokCredentialId: null,
      isByok: false,
      generationName: null,
      parentSpanId: null,
      sessionId: null,
      spanName: null,
      statusCode: '200',
      streamed: false,
      traceId: null,
      traceName: null,
      totalTokens: 42,
    })

    expect(generation.data).toMatchObject({
      api_type: 'embeddings',
      model: 'openai/text-embedding-3-small',
      tokens_completion: 0,
      tokens_prompt: 42,
      tokens_total: 42,
    })
  })

  it('preserves unknown generation latency as null instead of zero', () => {
    const generation = formatGenerationMetadata({
      id: 'usage_unknown_latency_123',
      appId: null,
      appCategories: null,
      appTitle: null,
      appUrl: null,
      apiType: 'completions',
      cacheDiscountMicroUsd: 0,
      cacheWriteTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      costMicroUsd: 0,
      createdAt: new Date('2026-05-25T10:00:00.000Z'),
      errorMessage: null,
      finishReason: null,
      latencyMs: null,
      model: 'openai/gpt-4.1-mini',
      promptTokens: 0,
      provider: 'openai',
      providerRequestId: null,
      responseCacheSourceId: null,
      byokCredentialId: null,
      isByok: false,
      generationName: null,
      parentSpanId: null,
      sessionId: null,
      spanName: null,
      statusCode: '200',
      streamed: false,
      traceId: null,
      traceName: null,
      totalTokens: 0,
    })

    expect(generation.data).toMatchObject({
      generation_time: null,
      latency_ms: null,
      latency: null,
      latency_seconds: null,
    })
    expect([
      generation.data.generation_time,
      generation.data.latency_ms,
      generation.data.latency,
      generation.data.latency_seconds,
    ]).not.toContain(0)
  })

  it('reports client-cancelled streams as cancelled errors', () => {
    const generation = formatGenerationMetadata({
      id: 'usage_cancelled_123',
      appId: null,
      appCategories: null,
      appTitle: null,
      appUrl: null,
      apiType: 'completions',
      cacheDiscountMicroUsd: 0,
      cacheWriteTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      costMicroUsd: 0,
      createdAt: new Date('2026-05-25T10:00:00.000Z'),
      errorMessage: 'client_cancelled',
      finishReason: 'cancelled',
      latencyMs: 30,
      model: 'openai/gpt-4.1-mini',
      promptTokens: 0,
      provider: 'openai',
      providerRequestId: 'req_cancelled_123',
      responseCacheSourceId: null,
      byokCredentialId: null,
      isByok: false,
      generationName: null,
      parentSpanId: null,
      sessionId: null,
      spanName: null,
      statusCode: '499',
      streamed: true,
      traceId: null,
      traceName: null,
      totalTokens: 0,
    })

    expect(generation.data).toMatchObject({
      cancelled: true,
      error: 'client_cancelled',
      finish_reason: 'cancelled',
      status: 'error',
      status_code: 499,
      streamed: true,
      total_cost_micro_usd: 0,
    })
  })
})
