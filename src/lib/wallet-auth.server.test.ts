import { betterAuth } from 'better-auth'
import { memoryAdapter } from 'better-auth/adapters/memory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { createSiweMessage } from 'viem/siwe'
import { createWalletAuth } from './wallet-auth.server'
import { createInvitationDatabaseHooks } from './invitation-policy.server'

const origin = 'http://127.0.0.1:3000'
afterEach(() => vi.unstubAllEnvs())

function setup(invited = true, appOrigin = origin) {
  const origin = appOrigin
  // Ephemeral test wallet only; never imported into a user wallet or persisted.
  const wallet = privateKeyToAccount(generatePrivateKey())
  const data = { user: [], session: [], account: [], verification: [], walletAddress: [] }
  const auth = betterAuth({
    baseURL: origin, secret: 'wallet-tests-only-secret-at-least-32-characters',
    database: memoryAdapter(data), trustedOrigins: [origin], logger: { disabled: true },
    databaseHooks: createInvitationDatabaseHooks(() => '', () => invited ? wallet.address : ''),
    plugins: [createWalletAuth(origin)],
  })
  const post = (path: string, body: unknown, cookie = '', requestOrigin = origin) => auth.handler(new Request(`${origin}/api/auth/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: requestOrigin, Cookie: cookie }, body: JSON.stringify(body),
  }))
  async function challenge(overrides: Partial<Parameters<typeof createSiweMessage>[0]> = {}) {
    const response = await post('siwe/nonce', { walletAddress: wallet.address, chainId: 1 })
    expect(response.status).toBe(200)
    const { nonce } = await response.json()
    const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
    expect(cookie).toContain('agw.siwe=')
    const message = createSiweMessage({ address: wallet.address, domain: new URL(origin).host, uri: origin, chainId: 1, version: '1', nonce, issuedAt: new Date(), expirationTime: new Date(Date.now() + 300_000), ...overrides })
    const signature = await wallet.signMessage({ message })
    return { body: { walletAddress: wallet.address, chainId: 1, message, signature }, cookie }
  }
  return { auth, wallet, data, post, challenge }
}

describe('real wallet signature authentication', () => {
  it('creates a public wallet account only after a real signature and keeps replay protection', async () => {
    vi.stubEnv('AUTH_PUBLIC_REGISTRATION_ENABLED', 'true')
    vi.stubEnv('INVITE_ONLY_ENABLED', 'false')
    const { post, challenge, data } = setup(false, 'https://wheelrouter.com')
    const { body, cookie } = await challenge()
    const response = await post('siwe/verify', body, cookie)
    expect(response.status).toBe(200)
    expect((await response.json()).success).toBe(true)
    expect(data.user).toHaveLength(1)
    expect(data.account).toHaveLength(1)
    expect(data.walletAddress).toHaveLength(1)
    expect((await post('siwe/verify', body, cookie)).status).toBe(401)
  })
  it.each([origin, 'http://localhost:3000'])('creates a real account/session on %s, and consumes the nonce once', async appOrigin => {
    const { auth, post, challenge, data } = setup(true, appOrigin)
    const { body, cookie } = await challenge()
    const result = await post('siwe/verify', body, cookie)
    expect(result.status).toBe(200)
    expect((await result.json()).success).toBe(true)
    expect(data.user).toHaveLength(1)
    expect(data.account).toHaveLength(1)
    expect(data.walletAddress).toHaveLength(1)
    const sessionCookie = result.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
    const session = await auth.api.getSession({ headers: new Headers({ cookie: sessionCookie }) })
    expect(session?.user.id).toBeTruthy()
    expect(session?.user.email).toMatch(/@wallet\.invalid$/)
    expect((await post('siwe/verify', body, cookie)).status).toBe(401)
  })
  it('rejects a signature from another wallet', async () => {
    const { post, challenge, data } = setup()
    const { body, cookie } = await challenge()
    body.signature = await privateKeyToAccount(generatePrivateKey()).signMessage({ message: body.message })
    expect((await post('siwe/verify', body, cookie)).status).toBe(401)
    expect(data.session).toHaveLength(0)
  })
  it.each([
    { domain: 'attacker.example' },
    { uri: 'https://attacker.example' },
    { expirationTime: new Date(Date.now() - 1000) },
    { issuedAt: new Date(Date.now() + 60_000) },
    { chainId: 10 },
  ])('rejects a signed message with mismatched/invalid constraints: %j', async overrides => {
    const { post, challenge, data } = setup()
    const { body, cookie } = await challenge(overrides)
    expect((await post('siwe/verify', body, cookie)).status).toBe(401)
    expect(data.session).toHaveLength(0)
  })
  it('binds the challenge to the originating browser and origin', async () => {
    const { post, challenge, wallet } = setup()
    const { body, cookie } = await challenge()
    expect((await post('siwe/verify', body)).status).toBe(401)
    expect((await post('siwe/verify', body, cookie, 'https://attacker.example')).status).toBe(403)
    expect((await post('siwe/nonce', { walletAddress: wallet.address }, '', 'https://attacker.example')).status).toBe(403)
    expect((await post('siwe/verify', body, cookie)).status).toBe(200)
  })
  it('preserves invitation gating and never trusts a supplied email', async () => {
    const { post, challenge, data } = setup(false)
    const { body, cookie } = await challenge()
    const result = await post('siwe/verify', { ...body, email: 'owner@example.com' }, cookie)
    expect(result.status).toBe(403)
    expect(data.user).toHaveLength(0)
    expect(data.session).toHaveLength(0)
  })
  it('logs the same wallet back in without duplicating its identity', async () => {
    const { post, challenge, data } = setup()
    for (let index = 0; index < 2; index++) {
      const { body, cookie } = await challenge()
      expect((await post('siwe/verify', body, cookie)).status).toBe(200)
    }
    expect(data.user).toHaveLength(1)
    expect(data.walletAddress).toHaveLength(1)
  })
})
