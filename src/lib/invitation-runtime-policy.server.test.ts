import { betterAuth } from 'better-auth'
import { memoryAdapter } from 'better-auth/adapters/memory'
import { afterEach, expect, it, vi } from 'vitest'
import { createRuntimeInvitationSessionHooks, createRuntimeInvitationSessionPlugin, isRuntimeInvitationIdentityAllowed, isRuntimeInvitationUserAllowed } from './invitation-runtime-policy.server'

afterEach(() => vi.unstubAllEnvs())

it('checks existing sign-in and old cached session cookies against the current invitation policy', async () => {
  let allowed = true
  const check = vi.fn(async () => allowed)
  const auth = betterAuth({
    baseURL: 'http://localhost:3090', secret: 'runtime-invitation-test-secret-at-least-32-characters',
    database: memoryAdapter({ user: [], session: [], account: [], verification: [] }),
    emailAndPassword: { enabled: true },
    session: { cookieCache: { enabled: true, maxAge: 3600 } },
    databaseHooks: createRuntimeInvitationSessionHooks(check),
    plugins: [createRuntimeInvitationSessionPlugin(check)],
    logger: { disabled: true },
  })
  const payload = { email: 'seed@example.test', password: 'synthetic-invitation-password', name: 'Seed' }
  const signup = await auth.api.signUpEmail({ body: payload, asResponse: true })
  expect(signup.status).toBe(200)
  const cookie = signup.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  const headers = new Headers({ cookie })
  const first = await auth.api.getSession({ headers })
  expect(first?.user.email).toBe(payload.email)
  allowed = false
  expect(await auth.api.getSession({ headers })).toBeNull()
  const http = await auth.handler(new Request('http://localhost:3090/api/auth/get-session', { headers }))
  expect(await http.json()).toBeNull()
  const login = await auth.api.signInEmail({ body: payload, asResponse: true })
  expect(login.status).toBe(403)
  expect(await login.json()).toMatchObject({ code: 'INVITATION_REQUIRED' })
})

it('does not trust a stale email and has no implicit administrator exception', async () => {
  const env = { INVITE_ONLY_ENABLED: 'true', INVITE_EMAIL_ALLOWLIST: 'seed@example.test' }
  const readUser = vi.fn().mockResolvedValue({ email: 'seed@example.test' })
  expect(await isRuntimeInvitationUserAllowed('user', { env, loadUser: readUser })).toBe(true)
  readUser.mockResolvedValue({ email: 'former@example.test' })
  expect(await isRuntimeInvitationUserAllowed('user', { env, loadUser: readUser })).toBe(false)
  expect(isRuntimeInvitationIdentityAllowed({ email: 'admin@example.test' }, env)).toBe(false)
})

it.each(['', '*', 'seed@example.test,invalid'])('fails closed for empty or malformed email allowlist %j', list => {
  expect(isRuntimeInvitationIdentityAllowed({ email: 'seed@example.test' }, { INVITE_ONLY_ENABLED: 'true', INVITE_EMAIL_ALLOWLIST: list })).toBe(false)
})
it.each(['', 'TRUE', 'yes'])('fails closed for invalid enabled flag %j', flag => {
  expect(isRuntimeInvitationIdentityAllowed({ email: 'seed@example.test' }, { INVITE_ONLY_ENABLED: flag, INVITE_EMAIL_ALLOWLIST: 'seed@example.test' })).toBe(false)
})
it('preserves legacy behavior without reading the database when runtime gating is unset or false', async () => {
  const readUser = vi.fn()
  for (const flag of [undefined, 'false']) expect(await isRuntimeInvitationUserAllowed('user', { env: { INVITE_ONLY_ENABLED: flag }, loadUser: readUser })).toBe(true)
  expect(readUser).not.toHaveBeenCalled()
})
it('keeps wallet invitations separate from email invitations', () => {
  const address = '0x' + 'a'.repeat(40)
  expect(isRuntimeInvitationIdentityAllowed({ email: address + '@wallet.invalid' }, { INVITE_ONLY_ENABLED: 'true', INVITE_EMAIL_ALLOWLIST: address + '@wallet.invalid' })).toBe(false)
  expect(isRuntimeInvitationIdentityAllowed({ email: address + '@wallet.invalid' }, { INVITE_ONLY_ENABLED: 'true', INVITE_WALLET_ALLOWLIST: address })).toBe(true)
})

it('does not let the local account-creation escape hatch bypass an enabled invitation boundary', async () => {
  vi.stubEnv('INVITE_ONLY_ENABLED', 'true')
  vi.stubEnv('INVITE_EMAIL_ALLOWLIST', 'seed@example.test')
  const { createInvitationDatabaseHooks } = await import('./invitation-policy.server')
  const auth = betterAuth({
    baseURL: 'http://localhost:3090', secret: 'runtime-invitation-test-secret-at-least-32-characters',
    database: memoryAdapter({ user: [], session: [], account: [], verification: [] }),
    emailAndPassword: { enabled: true },
    databaseHooks: createInvitationDatabaseHooks(() => '', () => '', () => true),
    logger: { disabled: true },
  })
  const response = await auth.api.signUpEmail({ body: { email: 'outsider@example.test', password: 'synthetic-invitation-password', name: 'Outsider' }, asResponse: true })
  expect(response.status).toBe(403)
  expect(await response.json()).toMatchObject({ code: 'INVITATION_REQUIRED' })
})
