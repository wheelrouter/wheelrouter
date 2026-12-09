import { describe, expect, it } from 'vitest'

import { findGatewayModel } from '#/lib/ai/models'
import {
  attachResponsesUsageCost,
  createResponsesIdempotencyConflictResponse,
  createResponsesTokenReservationBaseId,
  readResponsesUsageFromResponse,
  sanitizeResponsesProviderFailure,
  sanitizeResponsesRouteTrace,
  serializeResponsesRouteAttempts,
  stripGatewayResponsesFields,
  supportsOpenAIResponsesModel,
} from '#/lib/ai/responses-api.server'

describe('Responses TPM identity', () => {
  it('is stable for idempotent replay and isolated by API key scope', () => {
    const input = {
      apiKeyId: 'key-1',
      idempotencyKey: 'retry-1',
      userId: 'user-1',
      workspaceId: 'workspace-1',
    }
    expect(createResponsesTokenReservationBaseId(input)).toBe(
      createResponsesTokenReservationBaseId(input),
    )
    expect(createResponsesTokenReservationBaseId(input)).not.toBe(
      createResponsesTokenReservationBaseId({ ...input, apiKeyId: 'key-2' }),
    )
  })

  it('uses the shared 409 envelope for a replay that must not redispatch', async () => {
    const response = createResponsesIdempotencyConflictResponse()
    expect(response.status).toBe(409)
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'idempotency_conflict' },
    })
  })

  it('does not treat a successful JSON response without usage as zero tokens', async () => {
    await expect(
      readResponsesUsageFromResponse(
        Response.json({ id: 'resp_1', status: 'completed' }),
      ),
    ).resolves.toMatchObject({
      completionTokens: 0,
      hasReliableUsage: false,
      promptTokens: 0,
    })
  })

  it('accepts explicit zero usage as reliable provider evidence', async () => {
    await expect(
      readResponsesUsageFromResponse(
        Response.json({
          id: 'resp_1',
          status: 'completed',
          usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
        }),
      ),
    ).resolves.toMatchObject({
      completionTokens: 0,
      hasReliableUsage: true,
      promptTokens: 0,
      totalTokens: 0,
    })
  })
})

describe('supportsOpenAIResponsesModel', () => {
  it('keeps non-OpenAI text models out of the OpenAI-only adapter', () => {
    expect(
      supportsOpenAIResponsesModel(findGatewayModel('openai/gpt-4.1-mini')),
    ).toBe(true)
    expect(
      supportsOpenAIResponsesModel(
        findGatewayModel('anthropic/claude-sonnet-5'),
      ),
    ).toBe(false)
  })
})

describe('stripGatewayResponsesFields', () => {
  it('does not forward OpenRouter provider routing hints to OpenAI', () => {
    expect(
      stripGatewayResponsesFields({
        input: 'hello',
        model: 'openai/gpt-4.1-mini',
        provider: { order: ['openai'] },
      }),
    ).toEqual({
      input: 'hello',
      model: 'openai/gpt-4.1-mini',
    })
  })
})

describe('Responses provider failure diagnostics', () => {
  it('persists measured retry diagnostics without a private HTTP 500 code', () => {
    const attempts = [
      {
        byok: true,
        errorType: 'rate_limit_exceeded',
        latencyMs: 41,
        providerAttempts: 2,
        providerCode: 'rate_limit',
        retryAfterSeconds: 12,
        serviceTier: 'priority',
        status: 429,
        upstreamId: 'req_rate_limited',
      },
      {
        byok: false,
        errorType: 'server',
        latencyMs: 73,
        providerAttempts: 1,
        providerCode: 'private_internal_code',
        status: 500,
        upstreamId: 'req_failed',
      },
    ]

    expect(sanitizeResponsesRouteTrace(attempts)).toEqual([
      attempts[0],
      {
        byok: false,
        errorType: 'server',
        latencyMs: 73,
        providerAttempts: 1,
        status: 500,
        upstreamId: 'req_failed',
      },
    ])
    expect(
      JSON.parse(
        serializeResponsesRouteAttempts({
          attempts,
          model: 'openai/gpt-4.1-mini',
          provider: 'openai',
        }),
      ),
    ).toEqual([
      {
        errorType: 'rate_limit_exceeded',
        isByok: true,
        latencyMs: 41,
        model: 'openai/gpt-4.1-mini',
        provider: 'openai',
        providerAttempts: 2,
        providerCode: 'rate_limit',
        reason: 'rate_limited',
        retryAfterSeconds: 12,
        routedServiceTier: 'priority',
        status: 429,
        upstreamId: 'req_rate_limited',
      },
      {
        errorType: 'server',
        isByok: false,
        latencyMs: 73,
        model: 'openai/gpt-4.1-mini',
        provider: 'openai',
        providerAttempts: 1,
        reason: 'upstream_error',
        status: 500,
        upstreamId: 'req_failed',
      },
    ])
  })

  it('masks HTTP 500 bodies and private headers while retaining safe retry facts', async () => {
    const response = await sanitizeResponsesProviderFailure(
      Response.json(
        {
          error: {
            code: 'private_internal_code',
            message: 'database host and credential leaked',
            type: 'server_error',
          },
        },
        {
          headers: {
            'retry-after': '12',
            'x-private-debug': 'database host and credential leaked',
            'x-provider-attempts': '3',
            'x-provider-code': 'private_internal_code',
            'x-provider-error-type': 'server',
            'x-request-id': 'req_safe_123',
            'x-upstream-provider': 'OpenAI',
            'x-upstream-status': '500',
          },
          status: 500,
        },
      ),
    )

    expect(response.status).toBe(500)
    expect(response.headers.get('retry-after')).toBe('12')
    expect(response.headers.get('x-provider-attempts')).toBe('3')
    expect(response.headers.get('x-provider-error-type')).toBe('server')
    expect(response.headers.get('x-request-id')).toBe('req_safe_123')
    expect(response.headers.get('x-provider-code')).toBeNull()
    expect(response.headers.get('x-private-debug')).toBeNull()
    expect(await response.json()).toEqual({
      error: {
        code: 'server_error',
        message: 'Internal server error.',
      },
      error_type: 'server',
      metadata: null,
    })
  })

  it('maps retryable failures to the Responses skin', async () => {
    const response = Response.json(
      {
        error: {
          code: 'rate_limit',
          message: 'Retry later.',
          type: 'rate_limit_error',
        },
      },
      {
        headers: {
          'retry-after': '30',
          'x-provider-code': 'rate_limit',
          'x-provider-error-type': 'rate_limit_exceeded',
        },
        status: 429,
      },
    )

    const updated = await sanitizeResponsesProviderFailure(response)

    expect(updated.status).toBe(429)
    expect(updated.headers.get('retry-after')).toBe('30')
    expect(updated.headers.get('x-provider-code')).toBe('rate_limit')
    expect(await updated.json()).toEqual({
      error: {
        code: 'rate_limit_exceeded',
        message: 'Retry later.',
      },
      error_type: 'rate_limit_exceeded',
      metadata: null,
    })
  })
})

describe('attachResponsesUsageCost', () => {
  it('adds gateway cost details without removing provider response fields', async () => {
    const response = Response.json({
      id: 'resp_provider_123',
      model: 'gpt-4.1-mini',
      object: 'response',
      output_text: 'hello',
      usage: {
        input_tokens: 8,
        output_tokens: 3,
        total_tokens: 11,
      },
    })

    const updated = await attachResponsesUsageCost(response, {
      costMicroUsd: 17,
      generationId: 'usage_123',
      modelId: 'openai/gpt-4.1-mini',
    })
    const body = (await updated.json()) as {
      gateway_generation_id?: string
      id?: string
      model?: string
      output_text?: string
      upstream_model?: string
      usage?: {
        cost?: number
        cost_details?: { gateway_cost_micro_usd?: number }
        cost_micro_usd?: number
      }
    }

    expect(body.id).toBe('resp_provider_123')
    expect(body.gateway_generation_id).toBe('usage_123')
    expect(body.model).toBe('openai/gpt-4.1-mini')
    expect(body.upstream_model).toBe('gpt-4.1-mini')
    expect(body.output_text).toBe('hello')
    expect(body.usage?.cost).toBe(0.000017)
    expect(body.usage?.cost_micro_usd).toBe(17)
    expect(body.usage?.cost_details?.gateway_cost_micro_usd).toBe(17)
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

    const updated = await attachResponsesUsageCost(response, {
      costMicroUsd: 0,
      generationId: 'usage_failed',
      modelId: 'openai/gpt-4.1-mini',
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
})
