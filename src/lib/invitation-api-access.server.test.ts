import { afterEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ findKey: vi.fn(), readIdentity: vi.fn() }))
vi.mock('#/lib/api-keys.server', () => ({ findUserIdByApiKey: mocks.findKey }))
vi.mock('#/db', () => ({
  schema: { user: { id: 'id', email: 'email' } },
  db: { select: () => ({ from: () => ({ where: () => ({ limit: mocks.readIdentity }) }) }) },
}))
vi.mock('drizzle-orm', () => ({ eq: () => ({}) }))
import { authenticateApiRequest, authenticateOptionalApiRequest } from './openai-compatible'

afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks() })

it('revokes already issued bearer keys in both mandatory and optional authentication', async () => {
  vi.stubEnv('INVITE_ONLY_ENABLED', 'true')
  vi.stubEnv('INVITE_EMAIL_ALLOWLIST', 'seed@example.test')
  mocks.findKey.mockResolvedValue({ userId: 'owner', creatorUserId: 'owner', canManageKeys: false })
  mocks.readIdentity.mockResolvedValue([{ email: 'seed@example.test' }])
  const request = new Request('http://localhost/v1/models', { headers: { authorization: 'Bearer synthetic-key' } })
  expect(await authenticateApiRequest(request)).not.toBeInstanceOf(Response)
  vi.stubEnv('INVITE_EMAIL_ALLOWLIST', 'another@example.test')
  for (const authenticate of [authenticateApiRequest, authenticateOptionalApiRequest]) {
    const result = await authenticate(request)
    expect(result).toBeInstanceOf(Response)
    if (!(result instanceof Response)) throw Error('Expected invitation denial')
    expect(result.status).toBe(403)
    expect(await result.json()).toMatchObject({ error: { code: 'invitation_required' } })
  }
})

it('also rejects a key created by a withdrawn workspace member', async () => {
  vi.stubEnv('INVITE_ONLY_ENABLED', 'true')
  vi.stubEnv('INVITE_EMAIL_ALLOWLIST', 'owner@example.test')
  mocks.findKey.mockResolvedValue({ userId: 'owner', creatorUserId: 'former-member', canManageKeys: true })
  mocks.readIdentity.mockResolvedValueOnce([{ email: 'owner@example.test' }]).mockResolvedValueOnce([{ email: 'former@example.test' }])
  const result = await authenticateApiRequest(new Request('http://localhost/v1/keys', { headers: { authorization: 'Bearer synthetic-key' } }))
  expect(result).toBeInstanceOf(Response)
})
