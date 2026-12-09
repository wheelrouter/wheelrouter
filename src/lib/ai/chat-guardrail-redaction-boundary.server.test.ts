import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  evaluateContent: vi.fn(),
  evaluateGuardrail: vi.fn(),
  handleChat: vi.fn(),
  logRejection: vi.fn(),
  providerDispatch: vi.fn(),
  redactContent: vi.fn(),
}))

vi.mock('#/lib/openai-compatible', async (original) => ({
  ...await original<typeof import('#/lib/openai-compatible')>(),
  authenticateInferenceApiRequest: mocks.authenticate,
}))
vi.mock('#/lib/ai/runtime-model-catalog.server', async () => {
  const { gatewayModels } = await import('#/lib/ai/models')
  return {
    listCallableGatewayModels: async () => [
      gatewayModels.find((item) => item.id === 'openai/gpt-4.1-mini')!,
    ],
  }
})
vi.mock('#/lib/usage.server', () => ({
  getApiKeyRateLimit: async () => ({ allowed: true }),
  getUsageQuotaForUser: async () => ({ allowed: true }),
  getApiKeySpendLimit: async () => ({ budgetMicroUsd: null }),
  getWorkspaceSpendLimit: async () => ({ budgetMicroUsd: null }),
  logUsageRejectionEvent: mocks.logRejection,
}))
vi.mock('#/lib/guardrails.server', () => ({
  countOpenRouterGuardrailFlagsForRequest: async () => 0,
  evaluateOpenRouterGuardrailsForRequest: mocks.evaluateGuardrail,
  evaluateOpenRouterGuardrailContentForRequest: mocks.evaluateContent,
  redactOpenRouterGuardrailContentForRequest: mocks.redactContent,
}))
vi.mock('#/lib/credits.server', () => ({
  hasSufficientCredits: async () => ({ allowed: true }),
}))
vi.mock('#/lib/ai/chat-completions.server', () => ({
  handleChatCompletion: mocks.handleChat,
}))

import { handleChatCompletionsApiPost } from '#/lib/ai/chat-completions-api.server'
import { gatewayModels } from '#/lib/ai/models'

const model = gatewayModels.find((item) => item.id === 'openai/gpt-4.1-mini')!
const stoppedAfterProviderDispatch = new Error('fixture stops after provider dispatch')

function request(body: Record<string, unknown>) {
  return new Request('https://gateway.test/v1/chat/completions', {
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })
}

beforeEach(() => {
  vi.clearAllMocks()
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
  mocks.redactContent.mockImplementation(
    async ({ inputTexts }: { inputTexts: ReadonlyArray<string> }) => ({
      changed: false,
      redactionCount: 0,
      texts: inputTexts,
    }),
  )
  mocks.logRejection.mockResolvedValue({ id: 'generation-rejected' })
  mocks.handleChat.mockImplementation(async (body: Record<string, unknown>) => {
    mocks.providerDispatch(body)
    throw stoppedAfterProviderDispatch
  })
})

describe('Chat custom guardrail redaction at the provider boundary', () => {
  it('redacts eligible message text without mutating the caller payload or non-text data', async () => {
    mocks.redactContent.mockResolvedValue({
      changed: true,
      redactionCount: 3,
      texts: [
        'System [SECRET].',
        'User [SECRET].',
        'Assistant [SECRET].',
      ],
    })
    const imagePart = {
      image_url: { detail: 'high', url: 'https://assets.test/secret-image.png' },
      type: 'image_url',
    }
    const audioPart = {
      input_audio: { data: 'secret-audio', format: 'wav' },
      type: 'input_audio',
    }
    const assistantToolCall = {
      function: { arguments: '{"token":"secret-tool-call"}', name: 'lookup' },
      id: 'call-1',
      type: 'function',
    }
    const toolMessage = {
      content: 'Tool secret-delta.',
      role: 'tool',
      tool_call_id: 'call-1',
    }
    const originalBody = {
      messages: [
        { content: 'System secret-alpha.', role: 'system' },
        {
          content: [
            { text: 'User secret-beta.', type: 'text' },
            imagePart,
            audioPart,
          ],
          role: 'user',
        },
        {
          content: 'Assistant secret-gamma.',
          role: 'assistant',
          tool_calls: [assistantToolCall],
        },
        toolMessage,
      ],
      model: model.id,
    }
    const before = structuredClone(originalBody)

    await expect(
      handleChatCompletionsApiPost(request(originalBody)),
    ).rejects.toBe(stoppedAfterProviderDispatch)

    expect(originalBody).toEqual(before)
    expect(mocks.providerDispatch).toHaveBeenCalledOnce()
    expect(mocks.providerDispatch).toHaveBeenCalledWith({
      ...before,
      max_tokens: 1024,
      messages: [
        { content: 'System [SECRET].', role: 'system' },
        {
          content: [
            { text: 'User [SECRET].', type: 'text' },
            imagePart,
            audioPart,
          ],
          role: 'user',
        },
        {
          content: 'Assistant [SECRET].',
          role: 'assistant',
          tool_calls: [assistantToolCall],
        },
        toolMessage,
      ],
    })
  })

  it('lets a matching block take precedence and keeps plaintext out of rejection metadata', async () => {
    const blockedPlaintext = 'secret-blocked'
    mocks.evaluateContent.mockResolvedValue({
      action: 'block',
      code: 'guardrail_content_blocked',
      guardrailId: 'guardrail-id',
      guardrailName: 'Secrets policy',
      message: 'Guardrail "Secrets policy" blocked matching content.',
      redactions: [
        { label: '[SECRET]', pattern: 'secret-[a-z]+' },
      ],
    })

    const response = await handleChatCompletionsApiPost(
      request({
        messages: [{ content: `Do not dispatch ${blockedPlaintext}.`, role: 'user' }],
        model: model.id,
      }),
    )
    const responseBody = await response.json()
    const responseMetadata = JSON.stringify({
      body: responseBody,
      headers: Object.fromEntries(response.headers),
    })
    const auditMetadata = JSON.stringify(mocks.logRejection.mock.calls)

    expect(response.status).toBe(403)
    expect(responseBody).toMatchObject({
      error: { code: 'guardrail_content_blocked', type: 'permission_error' },
    })
    expect(mocks.providerDispatch).not.toHaveBeenCalled()
    expect(responseMetadata).not.toContain(blockedPlaintext)
    expect(auditMetadata).not.toContain(blockedPlaintext)
    expect(mocks.logRejection).toHaveBeenCalledWith(
      expect.objectContaining({
        errorMessage: 'guardrail_content_blocked',
        statusCode: 403,
        workspaceId: 'workspace-id',
      }),
    )
  })
})
