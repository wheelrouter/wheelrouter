import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  countFlags: vi.fn(),
  evaluateContent: vi.fn(),
  evaluateGuardrail: vi.fn(),
  finalizeTokens: vi.fn(),
  findCredentials: vi.fn(),
  findModel: vi.fn(),
  handleChat: vi.fn(),
  handleManagedCore: vi.fn(),
  logRejection: vi.fn(),
  logUsage: vi.fn(),
  markTokensDispatched: vi.fn(),
  providerDispatch: vi.fn(),
  redactContent: vi.fn(),
  reserveTokens: vi.fn(),
}))

vi.mock('#/lib/openai-compatible', async (original) => ({
  ...await original<typeof import('#/lib/openai-compatible')>(),
  authenticateInferenceApiRequest: mocks.authenticate,
}))
vi.mock('#/lib/guardrails.server', () => ({
  countOpenRouterGuardrailFlagsForRequest: mocks.countFlags,
  evaluateOpenRouterGuardrailContentForRequest: mocks.evaluateContent,
  evaluateOpenRouterGuardrailsForRequest: mocks.evaluateGuardrail,
  redactOpenRouterGuardrailContentForRequest: mocks.redactContent,
}))
vi.mock('#/lib/usage.server', () => ({
  applyLimitHeaders: vi.fn(),
  getApiKeyRateLimit: async () => ({ allowed: true }),
  getApiKeySpendLimit: async () => ({ budgetMicroUsd: null }),
  getUsageQuotaForUser: async () => ({ allowed: true }),
  getWorkspaceSpendLimit: async () => ({ budgetMicroUsd: null }),
  logUsageEvent: mocks.logUsage,
  logUsageRejectionEvent: mocks.logRejection,
}))
vi.mock('#/lib/byok.server', () => ({
  findByokCredentialsForRoute: mocks.findCredentials,
}))
vi.mock('#/lib/ai/providers/openai.server', () => ({
  createOpenAIResponse: mocks.providerDispatch,
}))
vi.mock('#/lib/api-key-token-limit.server', async (original) => ({
  ...await original<typeof import('#/lib/api-key-token-limit.server')>(),
  finalizeApiKeyTokenReservation: mocks.finalizeTokens,
  markApiKeyTokenReservationDispatched: mocks.markTokensDispatched,
  reserveApiKeyTokens: mocks.reserveTokens,
}))
vi.mock('#/lib/ai/chat-completions-api.server', () => ({
  handleChatCompletionsApiPost: mocks.handleChat,
}))
vi.mock('#/lib/ai/runtime-model-catalog.server', () => ({
  findCallableGatewayModel: mocks.findModel,
}))
vi.mock('#/lib/sub2api-managed-inference.server', () => ({
  handleManagedCoreInference: mocks.handleManagedCore,
}))

import { handleResponsesApiPost } from '#/lib/ai/responses-api.server'

const modelId = 'openai/gpt-4.1-mini'

function request(body: Record<string, unknown>) {
  return new Request('https://gateway.test/v1/responses', {
    body: JSON.stringify({ model: modelId, ...body }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  delete process.env.SUB2API_MANAGED_ENABLED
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
  mocks.findModel.mockResolvedValue({ id: modelId })
  mocks.redactContent.mockImplementation(
    async ({ inputTexts }: { inputTexts: ReadonlyArray<string> }) => ({
      changed: false,
      redactionCount: 0,
      texts: [...inputTexts],
    }),
  )
  mocks.findCredentials.mockResolvedValue([
    {
      apiKey: 'fixture-key',
      id: 'credential-id',
      isFallback: false,
      label: 'fixture',
      sortOrder: 0,
    },
  ])
  mocks.reserveTokens.mockResolvedValue({ created: true })
  mocks.markTokensDispatched.mockResolvedValue(undefined)
  mocks.finalizeTokens.mockResolvedValue(undefined)
  mocks.providerDispatch.mockResolvedValue(
    Response.json({
      id: 'resp-upstream',
      output: [],
      status: 'completed',
      usage: { input_tokens: 4, output_tokens: 1, total_tokens: 5 },
    }),
  )
  mocks.logUsage.mockImplementation(async (input) => ({ id: input.id }))
  mocks.logRejection.mockResolvedValue({ id: 'rejected-generation' })
  mocks.handleChat.mockResolvedValue(Response.json({
    choices: [{ finish_reason: 'stop', message: { content: 'ok' } }],
    id: 'chat-response',
    model: modelId,
    usage: { completion_tokens: 1, prompt_tokens: 1, total_tokens: 2 },
  }))
  mocks.handleManagedCore.mockResolvedValue(Response.json({ id: 'managed-response' }))
})

describe('native Responses content guardrails', () => {
  it('blocks with fixed redacted evidence before reservation or dispatch', async () => {
    const plaintext = 'never-log-this-match'
    mocks.evaluateContent.mockResolvedValue({
      action: 'block',
      code: 'guardrail_content_blocked',
      guardrailId: 'private-rule-id',
      guardrailName: `private rule for ${plaintext}`,
      message: `matched ${plaintext}`,
    })

    const response = await handleResponsesApiPost(request({
      input: `Please process ${plaintext}`,
      instructions: 'Follow policy.',
    }))
    const evidence = JSON.stringify({
      audit: mocks.logRejection.mock.calls,
      body: await response.json(),
      headers: Object.fromEntries(response.headers),
    })

    expect(response.status).toBe(403)
    expect(evidence).toContain('guardrail_content_blocked')
    expect(evidence).not.toContain(plaintext)
    expect(evidence).not.toContain('private-rule-id')
    expect(mocks.logRejection).toHaveBeenCalledWith(expect.objectContaining({
      errorMessage: 'guardrail_content_blocked',
      statusCode: 403,
    }))
    expect(mocks.reserveTokens).not.toHaveBeenCalled()
    expect(mocks.providerDispatch).not.toHaveBeenCalled()
  })

  it('redacts only provider-bound text on a clone and records aggregate counts', async () => {
    const image = { image_url: 'https://assets.test/private.png', type: 'input_image' }
    const toolData = { arguments: '{"private":"tool-value"}', type: 'computer_call' }
    const body = {
      input: [
        { text: 'User secret.', type: 'input_text', extra: 'preserve' },
        image,
        toolData,
      ],
      instructions: 'System secret.',
    }
    const before = structuredClone(body)
    mocks.redactContent.mockResolvedValue({
      changed: true,
      redactionCount: 2,
      texts: ['System [REDACTED].', 'User [REDACTED].'],
    })

    const response = await handleResponsesApiPost(request(body))

    expect(response.status).toBe(200)
    expect(body).toEqual(before)
    expect(mocks.evaluateContent).toHaveBeenCalledWith(expect.objectContaining({
      inputText: 'System secret.\nUser secret.',
    }))
    expect(mocks.providerDispatch).toHaveBeenCalledWith({
      input: [
        { text: 'User [REDACTED].', type: 'input_text', extra: 'preserve' },
        image,
        toolData,
      ],
      instructions: 'System [REDACTED].',
      max_output_tokens: 1024,
      model: 'gpt-4.1-mini',
      store: false,
    }, expect.any(Object))
    expect(mocks.logUsage).toHaveBeenCalledWith(expect.objectContaining({
      guardrailFlagCount: 2,
      guardrailRedactionCount: 2,
    }))
  })

  it('passes aggregate guardrail counts to managed-core inference', async () => {
    process.env.SUB2API_MANAGED_ENABLED = 'true'
    mocks.countFlags.mockResolvedValue(4)
    mocks.redactContent.mockResolvedValue({
      changed: true,
      redactionCount: 3,
      texts: ['Managed [REDACTED].'],
    })

    const response = await handleResponsesApiPost(request({ input: 'Managed secret.' }))

    expect(response.status).toBe(200)
    expect(mocks.handleManagedCore).toHaveBeenCalledWith(expect.objectContaining({
      body: expect.objectContaining({ input: 'Managed [REDACTED].' }),
      endpoint: '/responses',
      guardrailFlagCount: 4,
      guardrailRedactionCount: 3,
    }))
    expect(mocks.providerDispatch).not.toHaveBeenCalled()
    expect(mocks.reserveTokens).not.toHaveBeenCalled()
  })

  it('fails closed on malformed redaction output without reserving or dispatching', async () => {
    mocks.redactContent.mockResolvedValue({
      changed: true,
      redactionCount: 1,
      texts: [],
    })

    const response = await handleResponsesApiPost(request({ input: 'secret' }))

    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'guardrail_content_processing_failed' },
    })
    expect(mocks.logRejection).toHaveBeenCalledWith(expect.objectContaining({
      errorMessage: 'guardrail_content_processing_failed',
    }))
    expect(mocks.reserveTokens).not.toHaveBeenCalled()
    expect(mocks.providerDispatch).not.toHaveBeenCalled()
  })

  it('fails closed when redaction output expands beyond the provider-bound limit', async () => {
    mocks.redactContent.mockResolvedValue({
      changed: true,
      redactionCount: 1,
      texts: ['x'.repeat(65_537)],
    })

    const response = await handleResponsesApiPost(request({ input: 'secret' }))

    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'guardrail_content_processing_failed' },
    })
    expect(mocks.reserveTokens).not.toHaveBeenCalled()
    expect(mocks.providerDispatch).not.toHaveBeenCalled()
  })

  it('fails closed when aggregate provider-bound text exceeds the evaluator limit', async () => {
    const response = await handleResponsesApiPost(request({
      input: 'b'.repeat(65_536),
      instructions: 'a',
    }))

    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'guardrail_content_processing_failed' },
    })
    expect(mocks.evaluateContent).not.toHaveBeenCalled()
    expect(mocks.countFlags).not.toHaveBeenCalled()
    expect(mocks.redactContent).not.toHaveBeenCalled()
    expect(mocks.reserveTokens).not.toHaveBeenCalled()
    expect(mocks.providerDispatch).not.toHaveBeenCalled()
  })

  it.each([
    ['evaluation', 'evaluateContent'],
    ['flagging', 'countFlags'],
    ['redaction', 'redactContent'],
  ] as const)('normalizes %s failures without leaking their details', async (_, mockName) => {
    const privateFailure = 'private evaluator detail'
    mocks[mockName].mockRejectedValueOnce(new Error(privateFailure))

    const response = await handleResponsesApiPost(request({ input: 'hello' }))
    const evidence = JSON.stringify({
      audit: mocks.logRejection.mock.calls,
      body: await response.json(),
      headers: Object.fromEntries(response.headers),
    })

    expect(response.status).toBe(403)
    expect(evidence).toContain('guardrail_content_processing_failed')
    expect(evidence).not.toContain(privateFailure)
    expect(mocks.reserveTokens).not.toHaveBeenCalled()
    expect(mocks.providerDispatch).not.toHaveBeenCalled()
  })

  it('leaves chat-compatibility input to the existing Chat path', async () => {
    const response = await handleResponsesApiPost(request({
      input: [{
        content: [{ text: 'handled once', type: 'input_text' }],
        role: 'user',
        type: 'message',
      }],
    }))

    expect(response.status).toBe(200)
    expect(mocks.handleChat).toHaveBeenCalledOnce()
    expect(mocks.evaluateContent).not.toHaveBeenCalled()
    expect(mocks.redactContent).not.toHaveBeenCalled()
    expect(mocks.providerDispatch).not.toHaveBeenCalled()
  })
})
