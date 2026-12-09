import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Post = (input: { request: Request }) => Promise<Response>
const mocks = vi.hoisted(() => ({
  post: undefined as Post | undefined,
  workspace: vi.fn(), attachments: vi.fn(), settings: vi.fn(), connected: vi.fn(), provision: vi.fn(),
  accountedTools: vi.fn(), sessionForward: vi.fn(), findKey: vi.fn(), invited: vi.fn(), auto: vi.fn(), tools: vi.fn(),
  resolveNativeKey: vi.fn(), advertised: vi.fn(), nativePolicy: vi.fn(), dataPolicy: vi.fn(),
  reserve: vi.fn(), dispatched: vi.fn(), finalize: vi.fn(), insert: vi.fn(), update: vi.fn(), recover: vi.fn(), transport: vi.fn(),
}))
vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: { server: { handlers: { POST: Post } } }) => {
    mocks.post = options.server.handlers.POST
    return options
  },
}))
vi.mock('#/db', () => ({ schema: {}, db: { insert: () => ({ values: mocks.insert }), update: () => ({ set: () => ({ where: mocks.update }) }) } }))
vi.mock('#/lib/api-keys.server', () => ({ findUserIdByApiKey: mocks.findKey }))
vi.mock('#/lib/session.server', () => ({ readCurrentSession: vi.fn(), requireCurrentUser: vi.fn() }))
vi.mock('#/lib/invitation-runtime-policy.server', () => ({ isRuntimeInvitationUserAllowed: mocks.invited }))
vi.mock('#/lib/chat-key.server', () => ({
  resolveFirstPartyChatWorkspaceForCurrentUser: mocks.workspace,
  ensureFirstPartyChatKeyForCurrentUser: mocks.provision,
  requireFirstPartyChatInferenceForCurrentUser: vi.fn(),
}))
vi.mock('#/lib/chat/chat-workspace-attachments.server', () => ({
  materializeWorkspaceChatAttachmentsForCurrentUser: mocks.attachments,
  WorkspaceChatAttachmentError: class extends Error {},
}))
vi.mock('#/lib/chat-runtime-settings.server', () => ({ applyChatRuntimeSettingsToRequestForCurrentUser: mocks.settings }))
vi.mock('#/lib/sub2api-connected-chat.server', () => ({ tryHandleConnectedSub2ApiChatRequest: mocks.connected }))
vi.mock('#/lib/ai/accounted-server-tools-preparation.server', () => ({
  prepareAccountedServerTools: mocks.accountedTools,
  applyAccountedServerToolHeaders: (response: Response) => response,
  AccountedServerToolPreparationError: class extends Error {},
}))
vi.mock('#/lib/ai/chat-completions-api.server', async original => ({
  ...await original<typeof import('#/lib/ai/chat-completions-api.server')>(),
  handleChatCompletionsApiPost: mocks.sessionForward,
}))
vi.mock('#/lib/ai/auto-router-resolution.server', () => ({ resolveChatAutoRouter: mocks.auto }))
vi.mock('#/lib/ai/server-tools', async original => ({
  ...await original<typeof import('#/lib/ai/server-tools')>(), prepareChatServerTools: mocks.tools,
}))
vi.mock('#/lib/sub2api-managed-account.server', () => ({ resolveManagedCoreKey: mocks.resolveNativeKey }))
vi.mock('#/lib/ai/runtime-model-sources/sub2api-managed.server', () => ({ assertManagedCoreModelAdvertised: mocks.advertised }))
vi.mock('#/lib/sub2api-managed-native-policy-evidence', () => ({ assertManagedNativeModelPolicy: mocks.nativePolicy }))
vi.mock('#/lib/data-policy.server', () => ({ getDataPolicyForUserId: mocks.dataPolicy }))
vi.mock('#/lib/api-key-token-limit.server', async original => ({
  ...await original<typeof import('#/lib/api-key-token-limit.server')>(),
  reserveApiKeyTokens: mocks.reserve, markApiKeyTokenReservationDispatched: mocks.dispatched,
  finalizeApiKeyTokenReservation: mocks.finalize,
}))
vi.mock('#/lib/sub2api-managed-usage-recovery.server', () => ({ completeManagedUsageRecovery: mocks.recover }))

import '#/routes/api/chat/completions'
import { authenticateInferenceApiRequest } from '#/lib/openai-compatible'
import { handleManagedCoreInference } from '#/lib/sub2api-managed-inference.server'
import { gatewayModels } from '#/lib/ai/models'
const realChat = await vi.importActual<typeof import('#/lib/ai/chat-completions-api.server')>('#/lib/ai/chat-completions-api.server')

const model = gatewayModels.find(item => item.id === 'openai/gpt-4.1-mini')!
const actor = {
  apiKeyId: 'fixture-key', apiKeyName: 'Fixture', apiKeyHash: 'fixture-hash', creatorUserId: 'fixture-user',
  userId: 'fixture-user', workspaceId: 'fixture-workspace', allowedModels: [model.id],
  canManageKeys: false, includeByokUsageInLimits: true, requestsPerMinute: 100,
  monthlyBudgetMicroUsd: null, budgetResetInterval: 'monthly' as const, lastUsedAt: null, expiresAt: null,
}
function browserBody(): Record<string, unknown> {
  return { model: model.id, messages: [{ role: 'user', content: 'Hello' }], max_tokens: 768,
    temperature: 1, top_p: 1, stream: true, stream_options: { include_usage: true } }
}
function request(body: Record<string, unknown>, path = '/api/chat/completions') {
  return new Request('https://gateway.test' + path, { method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer sk-local-fixture' }, body: JSON.stringify(body) })
}
async function session(body: Record<string, unknown>) {
  if (!mocks.post) throw new Error('Session Chat route not registered')
  return mocks.post({ request: request(body) })
}
async function rejected(response: Response, code = 'managed_text_invalid_request', status = 400) {
  expect(response.status).toBe(status)
  expect(await response.json()).toMatchObject({ error: { code } })
}
function noSessionEffects() {
  for (const mock of [mocks.attachments, mocks.connected, mocks.provision, mocks.accountedTools, mocks.sessionForward]) expect(mock).not.toHaveBeenCalled()
}
function noNativeEffects() {
  for (const mock of [mocks.dataPolicy, mocks.resolveNativeKey, mocks.advertised, mocks.nativePolicy, mocks.reserve,
    mocks.dispatched, mocks.finalize, mocks.insert, mocks.update, mocks.recover, mocks.transport]) expect(mock).not.toHaveBeenCalled()
}
function outgoing(body: Record<string, unknown>, endpoint: '/chat/completions' | '/responses' = '/chat/completions') {
  return handleManagedCoreInference({ actor, body, model, endpoint, request: request(browserBody(), '/v1/chat/completions'),
    requestId: 'fixture-request', generationId: 'fixture-generation', estimatedTokens: 900, estimatedCostMicroUsd: 10000 })
}

beforeEach(() => {
  vi.resetAllMocks()
  for (const [name, value] of Object.entries({
    SUB2API_MANAGED_TEXT_ONLY: 'true', SUB2API_MANAGED_ENABLED: 'true', SUB2API_MANAGED_ENVIRONMENT: 'test',
    SUB2API_MANAGED_INSTANCE_ID: 'sandbox-text-boundary', SUB2API_MANAGED_API_BASE_URL: 'http://127.0.0.1:8091/api/v1',
    SUB2API_MANAGED_ADMIN_KEY: 'synthetic-not-used', SUB2API_MANAGED_SECRET: 'x'.repeat(32),
    SUB2API_MANAGED_GROUP_ID: '1', SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD: '1000000',
    SUB2API_MANAGED_SANDBOX: 'isolated', PLATFORM_ALLOWED_MODELS: model.id,
  })) vi.stubEnv(name, value)
  vi.stubGlobal('fetch', mocks.transport)
  mocks.workspace.mockResolvedValue('fixture-workspace')
  mocks.attachments.mockImplementation(async ({ body }: { body: unknown }) => body)
  mocks.settings.mockImplementation(async (input: Request) => input)
  mocks.connected.mockResolvedValue(null)
  mocks.provision.mockResolvedValue({ key: 'sk-local-fixture' })
  mocks.accountedTools.mockImplementation(async ({ body }: { body: Record<string, unknown> }) => ({ body, execution: null }))
  mocks.sessionForward.mockImplementation(async () => Response.json({ boundary: 'forwarded' }))
  mocks.findKey.mockResolvedValue(actor)
  mocks.invited.mockResolvedValue(true)
  mocks.auto.mockImplementation(async () => Response.json({ boundary: 'after-text-policy' }, { status: 202 }))
  mocks.dataPolicy.mockResolvedValue({ zdrOpenAI: false, zdrNonFrontier: false, ignoredProviders: [], allowedProviders: [] })
  mocks.resolveNativeKey.mockResolvedValue({ apiKey: 'synthetic-native-key', coreUserId: 1, coreKeyId: 1 })
  mocks.advertised.mockResolvedValue(undefined)
  mocks.nativePolicy.mockReturnValue(undefined)
  mocks.reserve.mockResolvedValue({ created: true })
  mocks.insert.mockResolvedValue(undefined)
  mocks.update.mockResolvedValue(undefined)
  mocks.dispatched.mockResolvedValue({ changed: true })
  mocks.recover.mockResolvedValue(undefined)
  mocks.transport.mockImplementation(async () => Response.json({ fixture: true }, { headers: { 'x-client-request-id': 'native-fixture' } }))
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('session text-only side-effect order', () => {
  it.each([
    ['workspace attachment', { messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'workspace:file', wheelrouter_source: 'workspace' } }] }] }],
    ['nested model tool', { tools: [{ type: 'openrouter:subagent' }] }],
    ['routing override', { provider: { order: ['openai'] } }],
    ['unknown field', { unreviewed_option: true }],
    ['oversized text', { messages: [{ role: 'user', content: 'x'.repeat(16385) }] }],
  ])('rejects %s before attachments, tools, connected or key provisioning', async (_name, invalid) => {
    await rejected(await session({ ...browserBody(), ...invalid }))
    expect(mocks.workspace).toHaveBeenCalledOnce()
    expect(mocks.settings).not.toHaveBeenCalled()
    noSessionEffects()
    noNativeEffects()
  })

  it.each([{ tools: [{ type: 'openrouter:subagent' }] }, { provider: { order: ['openai'] } }])('rechecks runtime settings injected options before tools: %j', async injected => {
    mocks.settings.mockImplementation(async () => request({ ...browserBody(), ...injected }))
    await rejected(await session(browserBody()))
    expect(mocks.settings).toHaveBeenCalledOnce()
    noSessionEffects()
    noNativeEffects()
  })

  it.each([['SUB2API_MANAGED_ENABLED', 'false'], ['SUB2API_MANAGED_TEXT_ONLY', 'invalid']])('fails closed on invalid configuration %s', async (name, value) => {
    vi.stubEnv(name, value)
    await rejected(await session(browserBody()), 'managed_text_policy_unavailable', 503)
    noSessionEffects()
    noNativeEffects()
  })

  it('accepts the real browser body with 768 output, sampling and streamed usage', async () => {
    const body = browserBody()
    expect((await session(body)).status).toBe(200)
    expect(mocks.sessionForward).toHaveBeenCalledOnce()
    const forwarded = mocks.sessionForward.mock.calls[0][0] as Request
    expect(await forwarded.json()).toEqual(body)
    expect(mocks.connected).not.toHaveBeenCalled()
    expect(mocks.attachments).not.toHaveBeenCalled()
  })

  it.each(['false', undefined])('preserves existing session tool preparation when opt-in is %s', async value => {
    vi.stubEnv('SUB2API_MANAGED_TEXT_ONLY', value)
    expect((await session({ ...browserBody(), tools: [{ type: 'openrouter:subagent' }] })).status).toBe(200)
    expect(mocks.accountedTools).toHaveBeenCalledOnce()
    expect(mocks.sessionForward).toHaveBeenCalledOnce()
  })
})

describe('preauthenticated and public Chat policy boundary', () => {
  it('does not let context.authenticated bypass tool rejection', async () => {
    await rejected(await realChat.handleChatCompletionsApiPost(request({ ...browserBody(), tools: [{ type: 'openrouter:subagent' }] }), { authenticated: actor }))
    expect(mocks.findKey).not.toHaveBeenCalled()
    expect(mocks.auto).not.toHaveBeenCalled()
    expect(mocks.tools).not.toHaveBeenCalled()
    noNativeEffects()
  })

  it('rejects preauthenticated Responses compatibility before routing or tools', async () => {
    await rejected(await realChat.handleChatCompletionsApiPost(request(browserBody(), '/responses'), { authenticated: actor, billingSurface: 'responses' }), 'managed_text_unsupported_endpoint')
    expect(mocks.auto).not.toHaveBeenCalled()
    noNativeEffects()
  })

  it('applies the default 768 bound before preauthenticated Chat continues', async () => {
    const body = browserBody(); delete body.max_tokens
    expect((await realChat.handleChatCompletionsApiPost(request(body), { authenticated: actor })).status).toBe(202)
    const normalized = mocks.auto.mock.calls[0][0] as Record<string, unknown>
    expect(normalized.max_tokens ?? normalized.max_completion_tokens).toBe(768)
  })

  it('keeps real bearer authentication and rejects non-Chat public inference', async () => {
    const result = await authenticateInferenceApiRequest(request(browserBody(), '/v1/responses'))
    expect(result).toBeInstanceOf(Response)
    if (!(result instanceof Response)) throw new Error('Expected policy rejection')
    await rejected(result, 'managed_text_unsupported_endpoint')
    expect(mocks.findKey).toHaveBeenCalledWith('sk-local-fixture')
    noNativeEffects()
  })
})

describe('managed outbound body revalidation', () => {
  it('validates the actual outgoing body instead of trusting the earlier Request body', async () => {
    await rejected(await outgoing({ ...browserBody(), tools: [{ type: 'openrouter:subagent' }] }))
    noNativeEffects()
  })

  it('rejects an internal Responses endpoint even with a Chat request URL', async () => {
    await rejected(await outgoing(browserBody(), '/responses'), 'managed_text_unsupported_endpoint')
    noNativeEffects()
  })

  it('rejects an excessive outgoing bound without silently clamping', async () => {
    await rejected(await outgoing({ ...browserBody(), max_tokens: 769 }))
    noNativeEffects()
  })

  it('sends the normalized default bound and usage options in the outgoing body', async () => {
    const body = browserBody(); delete body.max_tokens; delete body.stream_options
    const response = await outgoing(body)
    expect(response.status).toBe(200)
    await response.text()
    expect(mocks.transport).toHaveBeenCalledOnce()
    const [url, init] = mocks.transport.mock.calls[0] as [string, RequestInit]
    const sent = JSON.parse(String(init.body)) as Record<string, unknown>
    expect(url).toBe('http://127.0.0.1:8091/v1/chat/completions')
    expect(sent.max_tokens ?? sent.max_completion_tokens).toBe(768)
    expect(sent.stream_options).toEqual({ include_usage: true })
    expect(sent.model).toBe(model.upstreamModel)
    expect(mocks.reserve).toHaveBeenCalledOnce()
    expect(mocks.recover).toHaveBeenCalledOnce()
  })
})
