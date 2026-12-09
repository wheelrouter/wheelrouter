import { describe, expect, it, vi } from 'vitest'

import { findGatewayModel } from '#/lib/ai/models'
import {
  attachEmbeddingUsageCost,
  createEmbeddingIdempotencyConflictResponse,
  createEmbeddingRouteAttempts,
  countsEmbeddingAttemptTowardTokenLimit,
  deriveEmbeddingBillingIdentity,
  isEmbeddingIdempotencyConflict,
  normalizeEmbeddingProviderResponse,
  readEmbeddingUsageFromResponse,
  runEmbeddingBillingOperation,
  stripGatewayEmbeddingFields,
  supportsOpenAIEmbeddingModel,
} from '#/lib/ai/embeddings-api.server'
import { ApiKeyTokenReservationConflictError } from '#/lib/api-key-token-limit.server'

describe('embedding idempotency identity', () => {
  it('reserves TPM only for attempts included by the key BYOK policy', () => {
    expect(
      countsEmbeddingAttemptTowardTokenLimit({
        includeByokUsageInLimits: false,
        isByok: true,
      }),
    ).toBe(false)
    expect(
      countsEmbeddingAttemptTowardTokenLimit({
        includeByokUsageInLimits: false,
        isByok: false,
      }),
    ).toBe(true)
  })
  it('derives stable, scope-bound request and generation UUIDs', () => {
    const scope = {
      apiKeyId: 'key-1',
      idempotencyKey: 'embedding-operation-1',
      userId: 'user-1',
      workspaceId: 'workspace-1',
    }

    const first = deriveEmbeddingBillingIdentity(scope)
    expect(deriveEmbeddingBillingIdentity(scope)).toEqual(first)
    expect(first).toEqual({
      gatewayRequestId: 'fae83cef-4a39-5fc5-ad9d-212f4666b076',
      generationId: 'f31ba963-1401-557a-a2c5-aabf634fbadf',
    })
    expect(
      deriveEmbeddingBillingIdentity({ ...scope, apiKeyId: 'key-2' }),
    ).not.toEqual(first)
    expect(
      deriveEmbeddingBillingIdentity({ ...scope, workspaceId: null }),
    ).not.toEqual(first)
  })

  it.each(['', ' leading', 'trailing ', 'line\nbreak', 'x'.repeat(256)])(
    'rejects an invalid Idempotency-Key value',
    (idempotencyKey) => {
      expect(() =>
        deriveEmbeddingBillingIdentity({
          apiKeyId: 'key-1',
          idempotencyKey,
          userId: 'user-1',
          workspaceId: null,
        }),
      ).toThrow('Idempotency-Key')
    },
  )

  it('returns an explicit 409 when an existing operation cannot be replayed', async () => {
    expect(
      isEmbeddingIdempotencyConflict(
        new ApiKeyTokenReservationConflictError(),
      ),
    ).toBe(true)
    const response = createEmbeddingIdempotencyConflictResponse()
    expect(response.status).toBe(409)
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'idempotency_conflict' },
    })
  })
})

describe('embedding billing failure recovery', () => {
  it.each(['provider dispatch', 'usage settlement'])(
    'marks the request pending and preserves a %s error',
    async () => {
      const original = new DOMException('cancelled', 'AbortError')
      const markPending = vi.fn(async () => undefined)

      await expect(
        runEmbeddingBillingOperation(
          async () => {
            throw original
          },
          {
            generationId: 'generation-1',
            hasPlatformAttempts: () => true,
            requestId: 'request-1',
          },
          markPending,
        ),
      ).rejects.toBe(original)
      expect(markPending).toHaveBeenCalledWith({ requestId: 'request-1' })
    },
  )

  it('does not create a billing transition for a pure BYOK failure', async () => {
    const markPending = vi.fn(async () => undefined)
    await expect(
      runEmbeddingBillingOperation(
        async () => {
          throw new Error('provider failed')
        },
        {
          generationId: 'generation-1',
          hasPlatformAttempts: () => false,
          requestId: 'request-1',
        },
        markPending,
      ),
    ).rejects.toThrow('provider failed')
    expect(markPending).not.toHaveBeenCalled()
  })

  it('preserves the provider error when the pending transition also fails', async () => {
    const original = new Error('provider failed')
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(
      runEmbeddingBillingOperation(
        async () => {
          throw original
        },
        {
          generationId: 'generation-1',
          hasPlatformAttempts: () => true,
          requestId: 'request-1',
        },
        async () => {
          throw new Error('database unavailable')
        },
      ),
    ).rejects.toBe(original)
    expect(consoleError).toHaveBeenCalled()
    consoleError.mockRestore()
  })
})

describe('supportsOpenAIEmbeddingModel', () => {
  it('keeps text-only models out of the embedding adapter', () => {
    expect(
      supportsOpenAIEmbeddingModel(
        findGatewayModel('openai/text-embedding-3-small'),
      ),
    ).toBe(true)
    expect(
      supportsOpenAIEmbeddingModel(findGatewayModel('openai/gpt-4.1-mini')),
    ).toBe(false)
  })
})

describe('attachEmbeddingUsageCost', () => {
  it('reports zero BYOK platform debit separately from estimated upstream cost', async () => {
    const response = await attachEmbeddingUsageCost(
      Response.json({
        model: 'vendor/embedding',
        data: [{ embedding: 'AACAPw==', index: 0 }],
        usage: { prompt_tokens: 500, total_tokens: 500, cost: 0.0001 },
      }),
      {
        costMicroUsd: 0,
        upstreamCostMicroUsd: 100,
        generationId: 'gen_byok',
        modelId: 'vendor/embedding',
      },
    )
    expect(await response.json()).toMatchObject({
      data: [{ embedding: 'AACAPw==', index: 0 }],
      usage: {
        prompt_tokens: 500,
        total_tokens: 500,
        cost: 0,
        cost_micro_usd: 0,
        cost_details: {
          gateway_cost_micro_usd: 0,
          estimated_upstream_cost_micro_usd: 100,
        },
      },
    })
  })
  it('adds gateway cost details while preserving embedding data', async () => {
    const response = Response.json({
      data: [
        {
          embedding: [0.1, 0.2],
          index: 0,
          object: 'embedding',
        },
      ],
      model: 'text-embedding-3-small',
      object: 'list',
      usage: {
        prompt_tokens: 8,
        total_tokens: 8,
      },
    })

    const updated = await attachEmbeddingUsageCost(response, {
      costMicroUsd: 12,
      generationId: 'usage_123',
      modelId: 'openai/text-embedding-3-small',
    })
    const body = (await updated.json()) as {
      id?: string
      model?: string
      upstream_model?: string
      usage?: {
        cost?: number
        cost_details?: { gateway_cost_micro_usd?: number }
        cost_micro_usd?: number
      }
    }

    expect(body.id).toBe('usage_123')
    expect(body.model).toBe('openai/text-embedding-3-small')
    expect(body.upstream_model).toBe('text-embedding-3-small')
    expect(body.usage?.cost).toBe(0.000012)
    expect(body.usage?.cost_micro_usd).toBe(12)
    expect(body.usage?.cost_details?.gateway_cost_micro_usd).toBe(12)
  })

  it('preserves provider error envelopes without adding success fields', async () => {
    const response = Response.json(
      {
        error: {
          code: 'provider_unavailable',
          message: 'Provider unavailable.',
          type: 'server_error',
        },
      },
      { status: 503 },
    )

    const updated = await attachEmbeddingUsageCost(response, {
      costMicroUsd: 0,
      generationId: 'usage_failed',
      modelId: 'openai/text-embedding-3-small',
    })

    expect(updated.status).toBe(503)
    expect(await updated.json()).toEqual({
      error: {
        code: 'provider_unavailable',
        message: 'Provider unavailable.',
        type: 'server_error',
      },
    })
  })

  it('strips OpenRouter-only routing fields before upstream dispatch', () => {
    expect(
      stripGatewayEmbeddingFields({
        input: 'hello',
        input_type: 'search_query',
        model: 'openai/text-embedding-3-small',
        provider: { only: ['openai'] },
        user: 'user_123',
      }),
    ).toEqual({
      input: 'hello',
      model: 'openai/text-embedding-3-small',
      user: 'user_123',
    })
  })
})

describe('embedding usage evidence', () => {
  it('keeps missing successful usage unknown instead of treating it as zero', async () => {
    await expect(
      readEmbeddingUsageFromResponse(
        Response.json({ data: [{ embedding: [0.1], index: 0 }] }),
      ),
    ).resolves.toEqual({
      hasReliableUsage: false,
      promptTokens: 0,
      totalTokens: 0,
    })
  })
})

describe('embedding provider failure diagnostics', () => {
  it('serializes observed retry diagnostics without fake defaults', () => {
    const attempts = JSON.parse(
      createEmbeddingRouteAttempts({
        attempts: [
          {
            byok: true,
            errorType: 'rate_limit_exceeded',
            latencyMs: 18,
            providerAttempts: 3,
            providerCode: 'rate_limit',
            retryAfterSeconds: 7,
            status: 429,
            upstreamId: 'req_embedding_retry',
          },
          {
            byok: false,
            latencyMs: 24,
            status: 502,
          },
        ],
        model: 'openai/text-embedding-3-small',
        provider: 'openai',
      }),
    ) as Array<Record<string, unknown>>

    expect(attempts).toEqual([
      {
        errorType: 'rate_limit_exceeded',
        isByok: true,
        latencyMs: 18,
        model: 'openai/text-embedding-3-small',
        provider: 'openai',
        providerAttempts: 3,
        providerCode: 'rate_limit',
        reason: 'rate_limited',
        retryAfterSeconds: 7,
        status: 429,
        upstreamId: 'req_embedding_retry',
      },
      {
        isByok: false,
        latencyMs: 24,
        model: 'openai/text-embedding-3-small',
        provider: 'openai',
        reason: 'upstream_error',
        status: 502,
      },
    ])
    expect(attempts[1]).not.toHaveProperty('providerAttempts')
    expect(attempts[1]).not.toHaveProperty('providerCode')
    expect(attempts[1]).not.toHaveProperty('retryAfterSeconds')
  })

  it('replaces an unexpected provider 500 body with a stable gateway error', async () => {
    const response = normalizeEmbeddingProviderResponse(
      Response.json(
        {
          debug: { upstreamHost: 'internal.provider.example' },
          error: 'sensitive provider stack trace',
        },
        { status: 500 },
      ),
    )

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({
      error: {
        code: 'upstream_error',
        message: 'Upstream provider request failed.',
        param: null,
        type: 'api_error',
      },
    })
  })
})
