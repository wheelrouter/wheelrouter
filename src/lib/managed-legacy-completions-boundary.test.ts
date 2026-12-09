import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type PostHandler = (context: { request: Request }) => Promise<Response>
const boundary = vi.hoisted(() => ({ handlers: new Map<string, PostHandler>() }))
const mocks = vi.hoisted(() => ({
  findKey: vi.fn(), invitation: vi.fn(), provider: vi.fn(), credits: vi.fn(), settlement: vi.fn(),
  quota: vi.fn(), rate: vi.fn(), keySpend: vi.fn(), workspaceSpend: vi.fn(), usage: vi.fn(), rejection: vi.fn(),
  guardrail: vi.fn(), content: vi.fn(), flags: vi.fn(), redact: vi.fn(),
  reserveTokens: vi.fn(), dispatchTokens: vi.fn(), settleTokens: vi.fn(), releaseTokens: vi.fn(),
}))

// Capture real route registration while leaving the shared authentication and
// legacy completion handler intact. No server, database or network is needed.
vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: { server: { handlers: { POST: PostHandler } } }) => {
    boundary.handlers.set(path, options.server.handlers.POST)
    return options
  },
}))
vi.mock('#/lib/api-keys.server', () => ({ findUserIdByApiKey: mocks.findKey }))
vi.mock('#/lib/invitation-runtime-policy.server', () => ({ isRuntimeInvitationUserAllowed: mocks.invitation }))
vi.mock('#/lib/ai/chat-completions.server', () => ({ handleChatCompletion: mocks.provider }))
vi.mock('#/lib/credits.server', () => ({ hasSufficientCredits: mocks.credits, settleNonStreamingUsageBilling: mocks.settlement }))
vi.mock('#/lib/api-key-token-limit.server', () => ({
  reserveApiKeyTokens: mocks.reserveTokens, markApiKeyTokenReservationDispatched: mocks.dispatchTokens,
  settleApiKeyTokens: mocks.settleTokens, releaseApiKeyTokens: mocks.releaseTokens,
}))
vi.mock('#/lib/usage.server', () => ({
  getUsageQuotaForUser: mocks.quota, getApiKeyRateLimit: mocks.rate,
  getApiKeySpendLimit: mocks.keySpend, getWorkspaceSpendLimit: mocks.workspaceSpend,
  logUsageEvent: mocks.usage, logUsageRejectionEvent: mocks.rejection, applyLimitHeaders: vi.fn(),
}))
vi.mock('#/lib/guardrails.server', () => ({
  evaluateOpenRouterGuardrailsForRequest: mocks.guardrail,
  evaluateOpenRouterGuardrailContentForRequest: mocks.content,
  countOpenRouterGuardrailFlagsForRequest: mocks.flags,
  redactOpenRouterGuardrailContentForRequest: mocks.redact,
}))
vi.mock('#/lib/apps.server', () => ({ findDeveloperAppForAttribution: async () => null }))

import '../routes/v1/completions'
import '../routes/api/v1/completions'

const paths = ['/v1/completions', '/api/v1/completions']
const model = 'openai/gpt-4.1-mini'
const prompt = 'Complete this local boundary test.'

function request(path: string, stream = false) {
  return new Request('https://gateway.test' + path, {
    method: 'POST', headers: { authorization: 'Bearer sk-fixture-test', 'content-type': 'application/json' },
    body: JSON.stringify({ model, prompt, stream, max_tokens: 10 }),
  })
}
async function post(path: string, stream = false) {
  const handler = boundary.handlers.get(path)
  if (!handler) throw new Error('Expected real legacy route registration: ' + path)
  return handler({ request: request(path, stream) })
}
function providerResponse(byok: boolean) {
  return Response.json({ model, choices: [{ finish_reason: 'stop', message: { content: 'fixture completion' } }],
    usage: { prompt_tokens: 100, completion_tokens: 100, total_tokens: 200 } },
  { headers: { 'x-gateway-provider': 'openai', 'x-gateway-byok': String(byok) } })
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('Network is forbidden in boundary unit tests') }))
  vi.stubEnv('PLATFORM_ALLOWED_MODELS', model)
  mocks.findKey.mockResolvedValue({ apiKeyId: 'key-id', apiKeyHash: 'key-hash', apiKeyName: 'Boundary key',
    userId: 'user-id', creatorUserId: 'user-id', workspaceId: 'workspace-id', canManageKeys: false,
    allowedModels: [model], includeByokUsageInLimits: true, requestsPerMinute: 100,
    monthlyBudgetMicroUsd: null, budgetResetInterval: 'monthly' })
  mocks.invitation.mockResolvedValue(true)
  mocks.quota.mockResolvedValue({ allowed: true })
  mocks.rate.mockResolvedValue({ allowed: true })
  mocks.keySpend.mockResolvedValue({ budgetMicroUsd: null, remainingMicroUsd: null })
  mocks.workspaceSpend.mockResolvedValue({ budgetMicroUsd: null, remainingMicroUsd: null })
  mocks.guardrail.mockResolvedValue(null)
  mocks.content.mockResolvedValue(null)
  mocks.flags.mockResolvedValue(0)
  mocks.redact.mockImplementation(async ({ inputTexts }: { inputTexts: string[] }) => ({ changed: false, redactionCount: 0, texts: inputTexts }))
  mocks.credits.mockResolvedValue({ allowed: true, balanceMicroUsd: 1_000_000 })
  mocks.provider.mockImplementation(async () => providerResponse(false))
  mocks.usage.mockResolvedValue({ id: 'fixture-generation' })
  mocks.settlement.mockResolvedValue({ usageEvent: { id: 'fixture-generation' }, wallet: { balanceMicroUsd: 999_000 } })
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe.each(paths)('managed-only legacy boundary: %s', (path) => {
  it.each([false, true])('rejects stream=%s before provider, wallet, token or usage work', async (stream) => {
    vi.stubEnv('SUB2API_MANAGED_ENABLED', 'true')
    const response = await post(path, stream)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: { code: 'managed_core_unsupported_endpoint' } })
    expect(mocks.findKey).toHaveBeenCalledWith('sk-fixture-test')
    expect(mocks.invitation).toHaveBeenCalledWith('user-id')
    for (const effect of [mocks.provider, mocks.credits, mocks.settlement, mocks.reserveTokens,
      mocks.dispatchTokens, mocks.settleTokens, mocks.releaseTokens, mocks.usage,
      mocks.rejection, mocks.quota, mocks.rate, mocks.keySpend, mocks.workspaceSpend]) {
      expect(effect).not.toHaveBeenCalled()
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each([false, true])('preserves ordinary success when managed is disabled (BYOK response=%s)', async (byok) => {
    vi.stubEnv('SUB2API_MANAGED_ENABLED', 'false')
    mocks.provider.mockImplementation(async () => providerResponse(byok))
    const response = await post(path)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ choices: [{ text: 'fixture completion' }] })
    expect(mocks.provider).toHaveBeenCalledOnce()
    expect(mocks.credits).toHaveBeenCalledOnce()
    expect(response.headers.get('x-generation-id')).toBe('fixture-generation')
    expect(byok ? mocks.usage : mocks.settlement).toHaveBeenCalledOnce()
    expect(fetch).not.toHaveBeenCalled()
  })
})
