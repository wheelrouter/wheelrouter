import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  countFlags: vi.fn(),
  evaluateContent: vi.fn(),
  evaluateGuardrail: vi.fn(),
  hasSufficientCredits: vi.fn(),
  handleChat: vi.fn(),
  logRejection: vi.fn(),
  logUsage: vi.fn(),
  redactContent: vi.fn(),
  settleUsage: vi.fn(),
}))

vi.mock('#/lib/openai-compatible', async (original) => ({
  ...await original<typeof import('#/lib/openai-compatible')>(),
  authenticateInferenceApiRequest: mocks.authenticate,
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
vi.mock('#/lib/guardrails.server', () => ({
  countOpenRouterGuardrailFlagsForRequest: mocks.countFlags,
  evaluateOpenRouterGuardrailContentForRequest: mocks.evaluateContent,
  evaluateOpenRouterGuardrailsForRequest: mocks.evaluateGuardrail,
  redactOpenRouterGuardrailContentForRequest: mocks.redactContent,
}))
vi.mock('#/lib/credits.server', () => ({
  hasSufficientCredits: mocks.hasSufficientCredits,
  settleNonStreamingUsageBilling: mocks.settleUsage,
}))
vi.mock('#/lib/ai/chat-completions.server', () => ({
  handleChatCompletion: mocks.handleChat,
}))
vi.mock('#/lib/apps.server', () => ({
  findDeveloperAppForAttribution: async () => null,
}))

import { handleTextCompletionRequest } from '#/lib/ai/text-completions.server'

const modelId = 'openai/gpt-4.1-mini'
const privatePrompt = 'Send secret-alpha to the provider.'

function request(prompt: string | Array<string>) {
  return new Request('https://gateway.test/v1/completions', {
    body: JSON.stringify({ model: modelId, prompt }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })
}

beforeEach(() => {
  vi.resetAllMocks()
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
  mocks.redactContent.mockImplementation(
    async ({ inputTexts }: { inputTexts: ReadonlyArray<string> }) => ({
      changed: false,
      redactionCount: 0,
      texts: inputTexts,
    }),
  )
  mocks.hasSufficientCredits.mockResolvedValue({ allowed: true })
  mocks.handleChat.mockResolvedValue(Response.json({
    choices: [{ finish_reason: 'stop', message: { content: 'ok' } }],
    model: modelId,
    usage: { completion_tokens: 1, prompt_tokens: 4, total_tokens: 5 },
  }, {
    headers: {
      'x-gateway-byok': 'true',
      'x-gateway-provider': 'openai',
    },
  }))
  mocks.logRejection.mockResolvedValue({ id: 'rejected-generation' })
  mocks.logUsage.mockResolvedValue({ id: 'generation-id' })
})

describe('legacy Text Completions content guardrails', () => {
  it('blocks matched prompt content before credit checks or provider dispatch with fixed rejection evidence', async () => {
    mocks.evaluateContent.mockResolvedValue({
      action: 'block',
      code: 'guardrail_content_blocked',
      guardrailId: 'private-rule-id',
      guardrailName: 'Private secrets rule',
      message: `Blocked plaintext: ${privatePrompt}`,
      redactions: [{ label: '[SECRET]', pattern: 'secret-[a-z]+' }],
    })

    const response = await handleTextCompletionRequest(request(privatePrompt))
    const responseMetadata = JSON.stringify({
      body: await response.json(),
      headers: Object.fromEntries(response.headers),
    })
    const rejectionMetadata = JSON.stringify(mocks.logRejection.mock.calls)

    expect(response.status).toBe(403)
    expect(responseMetadata).toContain('guardrail_content_blocked')
    expect(responseMetadata).not.toContain(privatePrompt)
    expect(responseMetadata).not.toContain('Private secrets rule')
    expect(responseMetadata).not.toContain('secret-[a-z]+')
    expect(rejectionMetadata).not.toContain(privatePrompt)
    expect(rejectionMetadata).not.toContain('Private secrets rule')
    expect(mocks.logRejection).toHaveBeenCalledWith(expect.objectContaining({
      errorMessage: 'guardrail_content_blocked',
      statusCode: 403,
    }))
    expect(response.headers.get('x-generation-id')).toBe('rejected-generation')
    expect(mocks.countFlags).not.toHaveBeenCalled()
    expect(mocks.redactContent).not.toHaveBeenCalled()
    expect(mocks.hasSufficientCredits).not.toHaveBeenCalled()
    expect(mocks.settleUsage).not.toHaveBeenCalled()
    expect(mocks.handleChat).not.toHaveBeenCalled()
  })

  it('redacts a cloned prompt and records aggregate guardrail counts without plaintext', async () => {
    mocks.redactContent.mockResolvedValue({
      changed: true,
      redactionCount: 1,
      texts: ['Send [SECRET] to the provider.'],
    })

    const response = await handleTextCompletionRequest(request(privatePrompt))

    expect(response.status).toBe(200)
    expect(mocks.evaluateContent).toHaveBeenCalledWith(expect.objectContaining({
      inputText: privatePrompt,
    }))
    expect(mocks.handleChat).toHaveBeenCalledWith(expect.objectContaining({
      messages: [{ role: 'user', content: 'Send [SECRET] to the provider.' }],
    }), expect.any(Object))
    expect(mocks.logUsage).toHaveBeenCalledWith(expect.objectContaining({
      guardrailFlagCount: 2,
      guardrailRedactionCount: 1,
    }))
    expect(JSON.stringify(mocks.logUsage.mock.calls)).not.toContain(privatePrompt)
  })

  it('preserves prompt-array semantics by inspecting and redacting only the provider-bound first string', async () => {
    const prompts = ['First secret-alpha.', 'Second secret-beta.']
    const before = structuredClone(prompts)
    mocks.redactContent.mockResolvedValue({
      changed: true,
      redactionCount: 1,
      texts: ['First [SECRET].'],
    })

    const response = await handleTextCompletionRequest(request(prompts))

    expect(response.status).toBe(200)
    expect(prompts).toEqual(before)
    expect(mocks.evaluateContent).toHaveBeenCalledWith(expect.objectContaining({
      inputText: 'First secret-alpha.',
    }))
    expect(mocks.redactContent).toHaveBeenCalledWith(expect.objectContaining({
      inputTexts: ['First secret-alpha.'],
    }))
    expect(mocks.handleChat).toHaveBeenCalledWith(expect.objectContaining({
      messages: [{ role: 'user', content: 'First [SECRET].' }],
    }), expect.any(Object))
  })

  it('fails closed when the redactor returns a different prompt cardinality', async () => {
    const rawError = 'redactor returned zero items for one private prompt'
    mocks.redactContent.mockResolvedValue({
      changed: true,
      redactionCount: 1,
      texts: [],
      rawError,
    })

    const response = await handleTextCompletionRequest(
      request(['First secret-alpha.', 'Second secret-beta.']),
    )
    const metadata = JSON.stringify({
      body: await response.json(),
      headers: Object.fromEntries(response.headers),
      rejection: mocks.logRejection.mock.calls,
    })

    expect(response.status).toBe(403)
    expect(metadata).toContain('guardrail_content_blocked')
    expect(metadata).not.toContain(rawError)
    expect(metadata).not.toContain('secret-alpha')
    expect(metadata).not.toContain('secret-beta')
    expect(mocks.hasSufficientCredits).not.toHaveBeenCalled()
    expect(mocks.settleUsage).not.toHaveBeenCalled()
    expect(mocks.handleChat).not.toHaveBeenCalled()
  })

  it.each([
    {
      label: 'changed disagrees with output',
      result: { changed: false, redactionCount: 1, texts: ['[REDACTED]'] },
    },
    {
      label: 'changed output has no replacement count',
      result: { changed: true, redactionCount: 0, texts: ['[REDACTED]'] },
    },
    {
      label: 'replacement count is not a nonnegative integer',
      result: { changed: true, redactionCount: -1, texts: ['[REDACTED]'] },
    },
    {
      label: 'replacement text is not a string',
      result: { changed: true, redactionCount: 1, texts: [42] },
    },
  ])('fails closed when redaction metadata is incoherent: $label', async ({ result }) => {
    mocks.redactContent.mockResolvedValue(result)

    const response = await handleTextCompletionRequest(request(privatePrompt))

    expect(response.status).toBe(403)
    expect(mocks.logRejection).toHaveBeenCalledWith(expect.objectContaining({
      errorMessage: 'guardrail_content_blocked',
    }))
    expect(mocks.hasSufficientCredits).not.toHaveBeenCalled()
    expect(mocks.handleChat).not.toHaveBeenCalled()
  })

  it('rejects an oversized provider-bound prompt instead of evaluating a sliced prefix', async () => {
    const oversizedPrompt = `safe-prefix-${'x'.repeat(65_536)}`

    const response = await handleTextCompletionRequest(request(oversizedPrompt))
    const metadata = JSON.stringify({
      body: await response.json(),
      headers: Object.fromEntries(response.headers),
      rejection: mocks.logRejection.mock.calls,
    })

    expect(response.status).toBe(403)
    expect(metadata).toContain('guardrail_content_blocked')
    expect(metadata).not.toContain('safe-prefix')
    expect(mocks.evaluateContent).not.toHaveBeenCalled()
    expect(mocks.countFlags).not.toHaveBeenCalled()
    expect(mocks.redactContent).not.toHaveBeenCalled()
    expect(mocks.hasSufficientCredits).not.toHaveBeenCalled()
    expect(mocks.handleChat).not.toHaveBeenCalled()
  })

  it('fails closed without exposing a raw guardrail evaluation error', async () => {
    const rawError = 'database regex compiler exposed private-rule-id'
    mocks.evaluateContent.mockRejectedValue(new Error(rawError))

    const response = await handleTextCompletionRequest(request(privatePrompt))
    const metadata = JSON.stringify({
      body: await response.json(),
      headers: Object.fromEntries(response.headers),
      rejection: mocks.logRejection.mock.calls,
    })

    expect(response.status).toBe(403)
    expect(metadata).toContain('guardrail_content_blocked')
    expect(metadata).not.toContain(rawError)
    expect(metadata).not.toContain(privatePrompt)
    expect(mocks.hasSufficientCredits).not.toHaveBeenCalled()
    expect(mocks.handleChat).not.toHaveBeenCalled()
  })
})
