import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { handleChatCompletion } from '#/lib/ai/chat-completions.server'
import type { settlePlatformCredits } from '#/lib/inference-billing/platform-credit-reservation.server'

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  countFlags: vi.fn(),
  evaluateContent: vi.fn(),
  evaluateGuardrail: vi.fn(),
  findModel: vi.fn(),
  forbiddenIo: vi.fn(),
  finalizeStreamingBilling: vi.fn(),
  finalizeTokens: vi.fn(),
  handleChat: vi.fn(),
  logUsage: vi.fn(),
  prepareBilling: vi.fn(),
  recordPendingStream: vi.fn(),
  redactContent: vi.fn(),
  reserveTokens: vi.fn(),
  scheduleObservability: vi.fn(),
  settlePlatform: vi.fn(),
}))

vi.mock('#/db', () => ({
  db: new Proxy({}, { get: () => mocks.forbiddenIo }),
}))
vi.mock('undici', () => ({ fetch: mocks.forbiddenIo, ProxyAgent: class {} }))
vi.mock('#/lib/openai-compatible', async (original) => ({
  ...await original<typeof import('#/lib/openai-compatible')>(),
  authenticateInferenceApiRequest: mocks.authenticate,
}))
vi.mock('#/lib/ai/runtime-model-catalog.server', () => ({
  findCallableGatewayModel: mocks.findModel,
  listCallableGatewayModels: async () => [await mocks.findModel()],
}))
vi.mock('#/lib/usage.server', () => ({
  applyLimitHeaders: vi.fn(),
  getApiKeyRateLimit: async () => ({ allowed: true }),
  getApiKeySpendLimit: async () => ({ budgetMicroUsd: null }),
  getUsageQuotaForUser: async () => ({ allowed: true }),
  getWorkspaceSpendLimit: async () => ({ budgetMicroUsd: null }),
  logUsageEvent: mocks.logUsage,
}))
vi.mock('#/lib/guardrails.server', () => ({
  countOpenRouterGuardrailFlagsForRequest: mocks.countFlags,
  evaluateOpenRouterGuardrailContentForRequest: mocks.evaluateContent,
  evaluateOpenRouterGuardrailsForRequest: mocks.evaluateGuardrail,
  redactOpenRouterGuardrailContentForRequest: mocks.redactContent,
}))
vi.mock('#/lib/credits.server', () => ({
  finalizeStreamingUsageBilling: mocks.finalizeStreamingBilling,
  hasSufficientCredits: async () => ({ allowed: true }),
}))
vi.mock('#/lib/api-key-token-limit.server', async (original) => ({
  ...await original<typeof import('#/lib/api-key-token-limit.server')>(),
  reserveApiKeyTokens: mocks.reserveTokens,
  markApiKeyTokenReservationDispatched: vi.fn(),
  finalizeApiKeyTokenReservation: mocks.finalizeTokens,
}))
vi.mock('#/lib/inference-billing/platform-credit-reservation.server', async (original) => ({
  ...await original<typeof import('#/lib/inference-billing/platform-credit-reservation.server')>(),
  preparePlatformBillingReservation: mocks.prepareBilling,
  recordPendingPlatformStream: mocks.recordPendingStream,
  settlePlatformCredits: mocks.settlePlatform,
}))
vi.mock('#/lib/inference-billing/non-streaming-persistence.server', async (original) => ({
  ...await original<typeof import('#/lib/inference-billing/non-streaming-persistence.server')>(),
  markInferenceBillingAttemptDispatched: vi.fn(),
}))
vi.mock('#/lib/ai/chat-completions.server', () => ({
  handleChatCompletion: mocks.handleChat,
}))
vi.mock('#/lib/apps.server', () => ({
  findDeveloperAppForAttribution: async () => null,
}))
vi.mock('#/lib/observability-delivery.server', () => ({
  scheduleObservabilityTraceEvent: mocks.scheduleObservability,
}))
vi.mock('#/lib/generation-content.server', () => ({
  buildGenerationContentSnapshot: () => ({ input: null, output: null }),
  saveGenerationContentIfEnabled: async () => null,
}))

import { handleChatCompletionsApiPost } from '#/lib/ai/chat-completions-api.server'
import { gatewayModels } from '#/lib/ai/models'

const model = gatewayModels.find((item) => item.id === 'openai/gpt-4.1-mini')!
const matchedContent = 'prompt-injection secret-alpha'
const redactedContent = 'Send [REDACTED] to the provider.'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.forbiddenIo.mockImplementation(() => {
    throw new Error('Database and network I/O are forbidden in this test')
  })
  vi.stubGlobal('fetch', mocks.forbiddenIo)
  mocks.findModel.mockResolvedValue({ ...model, billingMode: 'external_byok' })
  mocks.finalizeStreamingBilling.mockResolvedValue(undefined)
  mocks.finalizeTokens.mockResolvedValue(undefined)
  mocks.reserveTokens.mockResolvedValue({ created: true })
  mocks.prepareBilling.mockResolvedValue({ reservationCreated: true, attemptId: 'attempt-id' })
  mocks.recordPendingStream.mockResolvedValue(undefined)
  mocks.settlePlatform.mockImplementation(async (input: Parameters<typeof settlePlatformCredits>[0]) => ({
    usageEvent: { id: input.usage.id },
    wallet: { balanceMicroUsd: 1_000_000 },
  }))
  mocks.authenticate.mockResolvedValue({
    allowedModels: [],
    apiKeyHash: 'key-hash',
    apiKeyId: 'key-id',
    apiKeyName: 'Guarded key',
    includeByokUsageInLimits: true,
    userId: 'user-id',
    workspaceId: 'workspace-id',
  })
  mocks.evaluateGuardrail.mockResolvedValue(null)
  mocks.evaluateContent.mockResolvedValue(null)
  mocks.countFlags.mockResolvedValue(2)
  mocks.redactContent.mockResolvedValue({
    changed: true,
    redactionCount: 3,
    texts: ['Send [REDACTED] to the provider.'],
  })
  mocks.handleChat.mockResolvedValue(Response.json(
    {
      choices: [{ finish_reason: 'stop', message: { content: 'ok' } }],
      model: 'openai/gpt-4.1-mini',
      usage: { completion_tokens: 1, prompt_tokens: 4, total_tokens: 5 },
    },
    {
      headers: {
        'x-gateway-byok': 'true',
        'x-gateway-model': 'openai/gpt-4.1-mini',
        'x-gateway-provider': 'openai',
      },
    },
  ))
  mocks.logUsage.mockResolvedValue({ id: 'generation-id' })
  mocks.scheduleObservability.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
  expect(mocks.forbiddenIo).not.toHaveBeenCalled()
})

function streamingRequest() {
  return new Request('https://gateway.test/v1/chat/completions', {
    body: JSON.stringify({
      messages: [{ content: `Send ${matchedContent} to the provider.`, role: 'user' }],
      model: model.id,
      stream: true,
      stream_options: { include_usage: true },
    }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })
}

function mockProviderStream(options: { platform: boolean; includeUsage?: boolean }) {
  // Include private output too: SSE content must not become audit metadata.
  const events = [
    { choices: [{ delta: { content: matchedContent }, index: 0, finish_reason: null }] },
    { choices: [{ delta: {}, index: 0, finish_reason: 'stop' }] },
    ...(options.includeUsage === false ? [] : [{
      choices: [],
      usage: { prompt_tokens: 17, completion_tokens: 9, total_tokens: 26 },
    }]),
  ]
  const sse = `${events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')}data: [DONE]\n\n`
  mocks.handleChat.mockImplementation(async (...[, context]: Parameters<typeof handleChatCompletion>) => {
    const attemptIndex = options.platform
      ? await context?.beforeAttempt?.({
          credential: null,
          model,
          route: { provider: 'openai', upstreamModel: 'gpt-4.1-mini' },
        })
      : undefined
    let offset = 0
    const bytes = new TextEncoder().encode(sse)
    return new Response(new ReadableStream<Uint8Array>({
      pull(controller) {
        if (offset >= bytes.length) {
          controller.close()
          return
        }
        // Split JSON and event delimiters across transport chunks.
        controller.enqueue(bytes.slice(offset, offset + 13))
        offset += 13
      },
    }), {
      headers: {
        'content-type': 'text/event-stream',
        'x-gateway-byok': String(!options.platform),
        'x-gateway-model': model.id,
        'x-gateway-provider': 'openai',
        ...(attemptIndex === undefined ? {} : {
          'x-gateway-billing-attempt-index': String(attemptIndex),
        }),
      },
    })
  })
  return sse
}

function expectPrivateAuditMetadata() {
  const metadata = JSON.stringify([
    mocks.logUsage.mock.calls,
    mocks.finalizeStreamingBilling.mock.calls,
    mocks.settlePlatform.mock.calls,
    mocks.recordPendingStream.mock.calls,
    mocks.scheduleObservability.mock.calls,
  ])
  expect(metadata).not.toContain(matchedContent)
  expect(metadata).not.toContain('secret-alpha')
  expect(metadata).not.toContain(redactedContent)
  expect(mocks.handleChat).toHaveBeenCalledWith(expect.objectContaining({
    messages: [{ role: 'user', content: redactedContent }],
    stream: true,
  }), expect.any(Object))
  expect(mocks.countFlags).toHaveBeenCalledOnce()
  expect(mocks.redactContent).toHaveBeenCalledOnce()
  expect(mocks.countFlags).toHaveBeenCalledWith(expect.objectContaining({
    inputText: expect.stringContaining(matchedContent),
  }))
}

describe('chat guardrail aggregate audit counts', () => {
  it('passes aggregate flag and redaction counts to usage logging without matched content', async () => {
    const matchedContent = 'prompt-injection secret-alpha'
    const matcherPattern = 'secret-[a-z]+'
    const matcherLabel = '[SECRET]'

    const response = await handleChatCompletionsApiPost(
      new Request('https://gateway.test/v1/chat/completions', {
        body: JSON.stringify({
          messages: [{ content: `Send ${matchedContent} to the provider.`, role: 'user' }],
          model: 'openai/gpt-4.1-mini',
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      }),
    )

    expect(response.status).toBe(200)
    expect(mocks.evaluateContent).toHaveBeenCalledOnce()
    expect(mocks.countFlags).toHaveBeenCalledOnce()
    expect(mocks.redactContent).toHaveBeenCalledOnce()
    expect(mocks.logUsage).toHaveBeenCalledOnce()
    expect(mocks.logUsage).toHaveBeenCalledWith(expect.objectContaining({
      guardrailFlagCount: 2,
      guardrailRedactionCount: 3,
    }))
    expect(mocks.countFlags.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.logUsage.mock.invocationCallOrder[0],
    )
    expect(mocks.redactContent.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.logUsage.mock.invocationCallOrder[0],
    )

    const persistedAudit = JSON.stringify(mocks.logUsage.mock.calls)
    expect(persistedAudit).not.toContain(matchedContent)
    expect(persistedAudit).not.toContain(matcherPattern)
    expect(persistedAudit).not.toContain(matcherLabel)
  })

  it('logs nonzero BYOK stream counts before consumption and finalizes the same event without replacing them', async () => {
    const sse = mockProviderStream({ platform: false })
    const response = await handleChatCompletionsApiPost(streamingRequest())

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/event-stream')
    expect(mocks.logUsage).toHaveBeenCalledOnce()
    expect(mocks.logUsage).toHaveBeenCalledWith(expect.objectContaining({
      guardrailFlagCount: 2,
      guardrailRedactionCount: 3,
      isByok: true,
      streamed: true,
      streamAccountingState: 'pending',
      streamAccountingClosedAt: null,
    }))
    expect(mocks.finalizeStreamingBilling).not.toHaveBeenCalled()
    expect(mocks.scheduleObservability).not.toHaveBeenCalled()

    await expect(response.text()).resolves.toBe(sse)

    expect(mocks.finalizeStreamingBilling).toHaveBeenCalledOnce()
    expect(mocks.finalizeStreamingBilling).toHaveBeenCalledWith(expect.objectContaining({
      usageEventId: response.headers.get('x-generation-id'),
      isByok: true,
      promptTokens: 17,
      completionTokens: 9,
      totalTokens: 26,
      finishReason: 'stop',
    }))
    // BYOK finalizes an existing row; the update must leave its audit columns alone.
    const finalization = mocks.finalizeStreamingBilling.mock.calls[0]![0]
    expect(finalization).not.toHaveProperty('guardrailFlagCount')
    expect(finalization).not.toHaveProperty('guardrailRedactionCount')
    expect(mocks.logUsage).toHaveBeenCalledOnce()
    expect(mocks.settlePlatform).not.toHaveBeenCalled()
    expect(mocks.scheduleObservability).toHaveBeenCalledOnce()
    expect(mocks.scheduleObservability).toHaveBeenCalledWith(expect.objectContaining({
      event: expect.objectContaining({
        generationId: response.headers.get('x-generation-id'),
        streamed: true,
        promptTokens: 17,
        completionTokens: 9,
        totalTokens: 26,
      }),
    }))
    expectPrivateAuditMetadata()
  })

  it.each([true, false])('preserves platform stream counts in deferred accounting (terminal usage=%s)', async (includeUsage) => {
    mocks.findModel.mockResolvedValue(model)
    const sse = mockProviderStream({ platform: true, includeUsage })
    const response = await handleChatCompletionsApiPost(streamingRequest())

    expect(response.status).toBe(200)
    expect(mocks.prepareBilling).toHaveBeenCalledOnce()
    expect(mocks.logUsage).not.toHaveBeenCalled()
    expect(mocks.settlePlatform).not.toHaveBeenCalled()
    expect(mocks.recordPendingStream).not.toHaveBeenCalled()
    expect(mocks.scheduleObservability).not.toHaveBeenCalled()

    await expect(response.text()).resolves.toBe(sse)

    const accounting = includeUsage ? mocks.settlePlatform : mocks.recordPendingStream
    expect(accounting).toHaveBeenCalledOnce()
    expect(accounting).toHaveBeenCalledWith(expect.objectContaining({
      usage: expect.objectContaining({
        id: response.headers.get('x-generation-id'),
        guardrailFlagCount: 2,
        guardrailRedactionCount: 3,
        isByok: false,
        streamed: true,
        streamAccountingState: includeUsage ? 'finalized' : 'pending',
        streamAccountingClosedAt: includeUsage ? expect.any(Date) : null,
        ...(includeUsage ? {
          promptTokens: 17,
          completionTokens: 9,
          totalTokens: 26,
          costMicroUsd: expect.any(Number),
        } : {
          costMicroUsd: null,
          errorMessage: 'stream_usage_unavailable',
        }),
      }),
    }))
    expect(includeUsage ? mocks.recordPendingStream : mocks.settlePlatform).not.toHaveBeenCalled()
    expect(mocks.logUsage).not.toHaveBeenCalled()
    expect(mocks.finalizeStreamingBilling).not.toHaveBeenCalled()
    expect(mocks.scheduleObservability).toHaveBeenCalledTimes(includeUsage ? 1 : 0)
    if (includeUsage) {
      expect(mocks.scheduleObservability).toHaveBeenCalledWith(expect.objectContaining({
        event: expect.objectContaining({
          generationId: response.headers.get('x-generation-id'),
          streamed: true,
          promptTokens: 17,
          completionTokens: 9,
          totalTokens: 26,
        }),
      }))
    }
    expectPrivateAuditMetadata()
  })
})
