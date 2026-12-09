import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  call: vi.fn(), log: vi.fn(), settle: vi.fn(), reserveTokens: vi.fn(),
  reserveCredits: vi.fn(), markDispatched: vi.fn(), pending: vi.fn(),
  pendingStream: vi.fn(), releaseCredits: vi.fn(), finalizeTokens: vi.fn(),
  credentials: vi.fn(), logRejection: vi.fn(),
}))
vi.mock('#/lib/openai-compatible', async (original) => ({
  ...await original<typeof import('#/lib/openai-compatible')>(),
  authenticateInferenceApiRequest: async () => ({
    apiKeyId: 'key', apiKeyHash: 'hash', userId: 'user', workspaceId: null,
    allowedModels: [], includeByokUsageInLimits: true,
  }),
}))
vi.mock('#/lib/usage.server', () => ({
  getApiKeyRateLimit: async () => ({ allowed: true }),
  getUsageQuotaForUser: async () => ({ allowed: true }),
  getApiKeySpendLimit: async () => ({ budgetMicroUsd: null }),
  getWorkspaceSpendLimit: async () => ({ budgetMicroUsd: null }),
  applyLimitHeaders: () => {}, logUsageEvent: mocks.log,
  logUsageRejectionEvent: mocks.logRejection,
}))
vi.mock('#/lib/guardrails.server', () => ({
  evaluateOpenRouterGuardrailsForRequest: async () => null,
  evaluateOpenRouterGuardrailContentForRequest: async () => null,
  countOpenRouterGuardrailFlagsForRequest: async () => 0,
  redactOpenRouterGuardrailContentForRequest: async (
    { inputTexts }: { inputTexts: ReadonlyArray<string> },
  ) => ({ changed: false, redactionCount: 0, texts: [...inputTexts] }),
}))
vi.mock('#/lib/byok.server', () => ({ findByokCredentialsForRoute: mocks.credentials }))
vi.mock('#/lib/ai/providers/openai.server', () => ({ createOpenAIResponse: mocks.call }))
vi.mock('#/lib/api-key-token-limit.server', async (original) => ({
  ...await original<typeof import('#/lib/api-key-token-limit.server')>(),
  reserveApiKeyTokens: mocks.reserveTokens,
  markApiKeyTokenReservationDispatched: async () => {},
  finalizeApiKeyTokenReservation: mocks.finalizeTokens,
}))
vi.mock('#/lib/inference-billing/platform-credit-reservation.server', async (original) => ({
  ...await original<typeof import('#/lib/inference-billing/platform-credit-reservation.server')>(),
  preparePlatformBillingReservation: mocks.reserveCredits,
  settlePlatformCredits: mocks.settle,
  releasePlatformBillingReservation: mocks.releaseCredits,
  recordPendingPlatformStream: mocks.pendingStream,
}))
vi.mock('#/lib/inference-billing/non-streaming-persistence.server', async (original) => ({
  ...await original<typeof import('#/lib/inference-billing/non-streaming-persistence.server')>(),
  markInferenceBillingAttemptDispatched: mocks.markDispatched,
  markInferenceBillingPendingReconciliation: mocks.pending,
}))
import { handleResponsesApiPost } from '#/lib/ai/responses-api.server'
import { InsufficientPlatformCreditsError } from '#/lib/inference-billing/platform-credit-reservation.server'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.credentials.mockResolvedValue([])
  mocks.reserveTokens.mockResolvedValue({ created: true })
  mocks.reserveCredits.mockResolvedValue({ reservationCreated: true })
  mocks.log.mockImplementation(async (input) => ({ id: input.id ?? 'generation' }))
  mocks.logRejection.mockResolvedValue({ id: 'rejected-generation' })
  mocks.settle.mockImplementation(async (input) => ({
    usageEvent: { id: input.terms.identity.generationId }, wallet: { balanceMicroUsd: 10 },
  }))
  mocks.markDispatched.mockResolvedValue(undefined)
  mocks.pending.mockResolvedValue(undefined)
  mocks.pendingStream.mockResolvedValue(undefined)
  mocks.finalizeTokens.mockResolvedValue(undefined)
})
function req(extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  return new Request('https://gateway.test/v1/responses', {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ model: 'openai/gpt-4.1-mini', input: 'hello', ...extra }),
  })
}
function jsonUsage(input = 1, output = 1) {
  return Response.json({ id: 'up', status: 'completed', output: [],
    usage: { input_tokens: input, output_tokens: output, total_tokens: input + output } })
}
function streamResponse(status = 'completed', usage: unknown = { input_tokens: 1, output_tokens: 1, total_tokens: 2 }) {
  return new Response(`event: response.${status}\ndata: ${JSON.stringify({
    type: `response.${status}`, sequence_number: 0,
    response: { id: 'up', status, model: 'gpt-4.1-mini', usage },
  })}\n\n`, { headers: { 'content-type': 'text/event-stream' } })
}
it.each([false, true])('rejects unfunded platform dispatch (stream=%s)', async (stream) => {
  mocks.reserveCredits.mockRejectedValueOnce(new InsufficientPlatformCreditsError(0))
  const result = await handleResponsesApiPost(req({ stream }))
  expect(result.status).toBe(402)
  expect(mocks.call).not.toHaveBeenCalled()
  expect(mocks.settle).not.toHaveBeenCalled()
  expect(mocks.finalizeTokens).toHaveBeenCalledWith(expect.objectContaining({
    outcome: { dispatched: false, kind: 'failed' },
  }))
})
it.each([
  { ignore: ['openai'] }, { only: ['anthropic'] },
  { order: ['anthropic'], allow_fallbacks: false },
  { max_price: { prompt: 0, completion: 0 } }, { zdr: true },
])('enforces native provider restrictions: %j', async (provider) => {
  const result = await handleResponsesApiPost(req({ provider }))
  expect(result.status).toBeGreaterThanOrEqual(400)
  expect(mocks.call).not.toHaveBeenCalled()
  expect(mocks.reserveCredits).not.toHaveBeenCalled()
})
it('accepts native OpenAI selection and records financial finalization atomically', async () => {
  mocks.call.mockResolvedValueOnce(jsonUsage())
  const result = await handleResponsesApiPost(req({ provider: { only: ['openai'], order: ['openai'] } }))
  expect(result.status).toBe(200)
  expect(mocks.reserveCredits.mock.invocationCallOrder[0]).toBeLessThan(mocks.call.mock.invocationCallOrder[0])
  expect(mocks.settle).toHaveBeenCalledWith(expect.objectContaining({
    billingFinalization: expect.objectContaining({ attemptIndex: 0, upstreamCostMicroUsd: 2 }),
    terms: expect.objectContaining({ identity: expect.objectContaining({ surface: 'responses' }) }),
  }))
  expect(mocks.call.mock.calls[0][0].provider).toBeUndefined()
})
it('preserves unknown JSON usage as null cost and retains its credit hold', async () => {
  mocks.call.mockResolvedValueOnce(Response.json({ id: 'up', status: 'completed', output: [] }))
  const result = await handleResponsesApiPost(req())
  expect(mocks.log).toHaveBeenCalledWith(expect.objectContaining({ costMicroUsd: null }))
  expect((await result.json()).usage.cost_micro_usd).toBeNull()
  expect(mocks.pending).toHaveBeenCalledOnce()
  expect(mocks.settle).not.toHaveBeenCalled()
  expect(mocks.releaseCredits).not.toHaveBeenCalled()
})
it('settles reliable zero usage rather than holding it as unknown', async () => {
  mocks.call.mockResolvedValueOnce(jsonUsage(0, 0))
  const result = await handleResponsesApiPost(req())
  expect((await result.json()).usage.cost_micro_usd).toBe(0)
  expect(mocks.settle).toHaveBeenCalledOnce()
  expect(mocks.pending).not.toHaveBeenCalled()
})
it.each([undefined, 17])('sends the same output cap used for authorization (%s)', async (max_output_tokens) => {
  mocks.call.mockResolvedValueOnce(jsonUsage())
  await handleResponsesApiPost(req({ max_output_tokens, instructions: '用中文简短回答' }))
  expect(mocks.call.mock.calls[0][0].max_output_tokens).toBe(max_output_tokens ?? 1024)
  expect(mocks.reserveTokens.mock.calls[0][0].estimatedTokens).toBeGreaterThan(max_output_tokens ?? 1024)
  expect(mocks.reserveTokens.mock.calls[0][0].generationId).toMatch(/^gen_/)
})
it.each(['completed', 'incomplete'])('settles native SSE only after reliable terminal usage (%s)', async (status) => {
  mocks.call.mockResolvedValueOnce(streamResponse(status))
  const result = await handleResponsesApiPost(req({ stream: true }))
  await result.text()
  expect(mocks.settle).toHaveBeenCalledOnce()
  expect(mocks.settle.mock.calls[0][0].usage.streamAccountingState).toBe('finalized')
  expect(mocks.log).not.toHaveBeenCalled()
  expect(mocks.pendingStream).not.toHaveBeenCalled()
})
it.each(['completed', 'failed'])('keeps missing/failed SSE usage pending (%s)', async (status) => {
  mocks.call.mockResolvedValueOnce(streamResponse(status, null))
  const result = await handleResponsesApiPost(req({ stream: true }))
  await result.text()
  expect(mocks.settle).not.toHaveBeenCalled()
  expect(mocks.pendingStream).toHaveBeenCalledWith(expect.objectContaining({
    usage: expect.objectContaining({ costMicroUsd: null, streamAccountingState: 'pending' }),
  }))
})
it('cancelling native SSE retains the hold and closes upstream', async () => {
  const cancel = vi.fn()
  mocks.call.mockResolvedValueOnce(new Response(new ReadableStream({ cancel }), {
    headers: { 'content-type': 'text/event-stream' },
  }))
  const result = await handleResponsesApiPost(req({ stream: true }))
  await result.body!.cancel()
  expect(cancel).toHaveBeenCalledOnce()
  expect(mocks.settle).not.toHaveBeenCalled()
  expect(mocks.pendingStream).toHaveBeenCalledWith(expect.objectContaining({
    usage: expect.objectContaining({ costMicroUsd: null, statusCode: 499 }),
  }))
})
it('rejects a replay before any second upstream dispatch', async () => {
  mocks.reserveTokens.mockResolvedValueOnce({ created: false })
  const result = await handleResponsesApiPost(req({}, { 'idempotency-key': 'one-request' }))
  expect(result.status).toBe(409)
  expect(mocks.call).not.toHaveBeenCalled()
})
it('BYOK does not reserve platform funds', async () => {
  mocks.credentials.mockResolvedValueOnce([{ apiKey: 'synthetic-fixture', id: 'credential', label: 'fixture', isFallback: false, sortOrder: 0 }])
  mocks.call.mockResolvedValueOnce(jsonUsage())
  const result = await handleResponsesApiPost(req())
  expect(result.status).toBe(200)
  expect(mocks.reserveCredits).not.toHaveBeenCalled()
  expect(mocks.settle).not.toHaveBeenCalled()
})

it('retains a failed platform attempt when a later BYOK attempt succeeds', async () => {
  mocks.credentials.mockResolvedValueOnce([{ apiKey: 'synthetic-fixture', id: 'credential', label: 'fixture', isFallback: true, sortOrder: 0 }])
  mocks.call.mockResolvedValueOnce(Response.json({ error: { message: 'fixture failure' } }, { status: 502 }))
    .mockResolvedValueOnce(jsonUsage())
  const result = await handleResponsesApiPost(req())
  expect(result.status).toBe(200)
  expect(mocks.reserveCredits).toHaveBeenCalledOnce()
  expect(mocks.call).toHaveBeenCalledTimes(2)
  expect(mocks.settle).not.toHaveBeenCalled()
  expect(mocks.pending).toHaveBeenCalledOnce()
  expect(mocks.releaseCredits).not.toHaveBeenCalled()
})

it('retains dispatched funds when persistence fails after upstream completion', async () => {
  mocks.call.mockResolvedValueOnce(jsonUsage())
  mocks.settle.mockRejectedValueOnce(new Error('synthetic settlement failure'))
  await expect(handleResponsesApiPost(req())).rejects.toThrow('synthetic settlement failure')
  expect(mocks.pending).toHaveBeenCalled()
  expect(mocks.releaseCredits).not.toHaveBeenCalled()
})

it.each([
  { previous_response_id: 'resp_remote_history' },
  { prompt: { id: 'pmpt_remote_template', version: '1' } },
  { conversation: 'conv_remote_history' },
  { conversation: { id: 'conv_remote_history' } },
  { background: true },
  { store: true },
])('rejects unsupported stateful/background controls before reserving funds: %j', async (control) => {
  for (const stream of [false, true]) {
    mocks.call.mockResolvedValueOnce(jsonUsage())
    const response = await handleResponsesApiPost(req({ ...control, stream }))
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: { code: 'unsupported_responses_control' } })
  }
  expect(mocks.call).not.toHaveBeenCalled()
  expect(mocks.reserveCredits).not.toHaveBeenCalled()
  expect(mocks.reserveTokens).not.toHaveBeenCalled()
})
it('disables upstream storage by default while retaining synchronous native Responses', async () => {
  mocks.call.mockResolvedValueOnce(jsonUsage())
  const response = await handleResponsesApiPost(req())
  expect(response.status).toBe(200)
  expect(mocks.call.mock.calls[0][0]).toMatchObject({ store: false, max_output_tokens: 1024 })
})
