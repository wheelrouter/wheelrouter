import { betterAuth } from 'better-auth'
import { memoryAdapter } from 'better-auth/adapters/memory'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createInvitationDatabaseHooks } from './invitation-policy.server'

const origin = 'http://localhost:3000'
const password = 'invitation-test-password'

function createTestAuth(
  readAllowlist: () => string | undefined,
  readProviderEmail: () => string = () => 'oauth@example.test',
  providerEmailVerified = true,
) {
  const provider = {
    clientId: 'test-client-id',
    clientSecret: 'test-client-secret',
    getUserInfo: async () => ({
      user: {
        id: readProviderEmail(),
        email: readProviderEmail(),
        name: 'OAuth developer',
        emailVerified: providerEmailVerified,
      },
      data: {},
    }),
  }
  return betterAuth({
    baseURL: origin,
    secret: 'invitation-tests-only-secret-at-least-32-characters',
    database: memoryAdapter({
      user: [],
      account: [],
      session: [],
      verification: [],
    }),
    emailAndPassword: { enabled: true },
    socialProviders: { google: provider, github: provider },
    databaseHooks: createInvitationDatabaseHooks(readAllowlist),
    trustedOrigins: [origin],
    logger: { disabled: true },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

async function oauthCallback(
  auth: ReturnType<typeof createTestAuth>,
  provider: 'google' | 'github',
) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL | Request) => {
      if (
        ![
          'https://github.com/login/oauth/access_token',
          'https://oauth2.googleapis.com/token',
        ].includes(String(url))
      ) {
        throw new Error('Unexpected external request in invitation test')
      }
      return Response.json({
        access_token: 'test-access-token',
        token_type: 'Bearer',
        expires_in: 3600,
      })
    }),
  )
  const start = await auth.handler(
    post('sign-in/social', {
      provider,
      callbackURL: `${origin}/onboarding`,
      disableRedirect: true,
      loginHint: 'invited@example.test',
    }),
  )
  expect(start.status).toBe(200)
  const { url } = await start.json()
  const state = new URL(url).searchParams.get('state')
  expect(state).toBeTruthy()
  const cookie = start.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ')
  return auth.handler(
    new Request(
      `${origin}/api/auth/callback/${provider}?code=test-code&state=${encodeURIComponent(state!)}`,
      {
        headers: { Cookie: cookie },
      },
    ),
  )
}

function post(path: string, body: Record<string, unknown>) {
  return new Request(`${origin}/api/auth/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify(body),
  })
}

function signUp(email: string) {
  return post('sign-up/email', { email, password, name: 'Invited developer' })
}

describe('invitation policy at the auth HTTP boundary', () => {
  it.each(['google', 'github'] as const)(
    'automatically creates a verified ordinary %s account in public registration mode',
    async provider => {
      vi.stubEnv('AUTH_PUBLIC_REGISTRATION_ENABLED', 'true')
      vi.stubEnv('INVITE_ONLY_ENABLED', 'false')
      const auth = createTestAuth(() => undefined)
      const response = await oauthCallback(auth, provider)
      expect(response.headers.get('location')).toBe(`${origin}/onboarding`)
      expect(response.headers.get('set-cookie')).toContain('session_token')
      const returning = await oauthCallback(auth, provider)
      expect(returning.headers.get('location')).toBe(`${origin}/onboarding`)
      expect(returning.headers.get('set-cookie')).toContain('session_token')
    },
  )

  it('never allows a password signup to impersonate a reserved wallet identity', async () => {
    vi.stubEnv('AUTH_PUBLIC_REGISTRATION_ENABLED', 'true')
    const auth = createTestAuth(() => undefined)
    const response = await auth.handler(signUp('0x0000000000000000000000000000000000000001@wallet.invalid'))
    expect(response.status).toBe(403)
  })

  it.each(['google', 'github'] as const)('does not create an unverified %s identity in public mode', async provider => {
    vi.stubEnv('AUTH_PUBLIC_REGISTRATION_ENABLED', 'true')
    const auth = createTestAuth(() => undefined, () => 'oauth@example.test', false)
    const response = await oauthCallback(auth, provider)
    expect(response.headers.get('location')).toContain('invitation')
    expect(response.headers.get('set-cookie') ?? '').not.toContain('session_token')
  })

  it('keeps the explicit invitation-only fence above public registration', async () => {
    vi.stubEnv('AUTH_PUBLIC_REGISTRATION_ENABLED', 'true')
    vi.stubEnv('INVITE_ONLY_ENABLED', 'true')
    const auth = createTestAuth(() => undefined)
    expect((await auth.handler(signUp('new@example.test'))).status).toBe(403)
  })

  it.each(['false', '', 'TRUE', 'tru'])('does not enable public registration for %s', async value => {
    vi.stubEnv('AUTH_PUBLIC_REGISTRATION_ENABLED', value)
    const auth = createTestAuth(() => undefined)
    expect((await auth.handler(signUp('new@example.test'))).status).toBe(403)
  })
  it.each(['google', 'github'] as const)(
    'applies invitations to %s OAuth creation without blocking returning users',
    async (provider) => {
      let configuration: string | undefined = 'invited@example.test'
      const auth = createTestAuth(() => configuration)
      const denied = await oauthCallback(auth, provider)
      expect(denied.status).toBe(302)
      expect(
        new URL(denied.headers.get('location')!).searchParams.get('error'),
      ).toContain('invitation')
      expect(denied.headers.get('set-cookie') ?? '').not.toContain(
        'session_token',
      )

      configuration = 'oauth@example.test'
      const registered = await oauthCallback(auth, provider)
      expect(registered.headers.get('location')).toBe(`${origin}/onboarding`)
      expect(registered.headers.get('set-cookie')).toContain('session_token')

      configuration = undefined
      const returning = await oauthCallback(auth, provider)
      expect(returning.headers.get('location')).toBe(`${origin}/onboarding`)
      expect(returning.headers.get('set-cookie')).toContain('session_token')
    },
  )

  it('does not widen an invitation to aliases or lookalike domains', async () => {
    const auth = createTestAuth(() => 'invited@example.test')
    for (const email of [
      'invited+other@example.test',
      'invited@example.test.evil.test',
      'other@example.test',
    ]) {
      const response = await auth.handler(signUp(email))
      expect(response.status).toBe(403)
      expect(await response.json()).toMatchObject({
        code: 'INVITATION_REQUIRED',
      })
    }
  })

  it('reads invitation changes for new accounts while existing password users can still log in', async () => {
    let configuration: string | undefined = 'existing@example.test'
    const auth = createTestAuth(() => configuration)
    expect((await auth.handler(signUp('existing@example.test'))).status).toBe(
      200,
    )
    configuration = undefined

    const login = await auth.handler(
      post('sign-in/email', { email: 'existing@example.test', password }),
    )
    expect(login.status).toBe(200)
    expect(login.headers.get('set-cookie')).toContain('session_token')
    expect((await auth.handler(signUp('new@example.test'))).status).toBe(403)

    configuration = 'new@example.test'
    expect((await auth.handler(signUp('new@example.test'))).status).toBe(200)
  })

  it.each([
    '',
    '   \n , ',
    '*',
    '*@example.test',
    'invited@example.test, malformed',
  ])(
    'fails closed for empty or invalid invitation configuration %j',
    async (configuration) => {
      const auth = createTestAuth(() => configuration)
      const response = await auth.handler(signUp('invited@example.test'))

      expect(response.status).toBe(403)
      expect(await response.json()).toEqual({
        code: 'INVITATION_REQUIRED',
        message: 'An invitation is required to create an account.',
      })
    },
  )

  it('admits an exact invited address with case and list whitespace normalized', async () => {
    const auth = createTestAuth(
      () => ' other@example.test,\n  Invited@EXAMPLE.TEST  \n',
    )
    const response = await auth.handler(signUp('INVITED@example.test'))

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      user: { email: 'invited@example.test' },
    })
    expect(response.headers.get('set-cookie')).toContain('session_token')
  })

  it('denies new email accounts when no invitation list is configured', async () => {
    const auth = createTestAuth(() => undefined)
    const response = await auth.handler(signUp('new@example.test'))

    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({
      code: 'INVITATION_REQUIRED',
    })
    expect(response.headers.get('set-cookie') ?? '').not.toContain(
      'session_token',
    )
  })

  it('allows account creation only for an explicitly enabled loopback development preview', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('BETTER_AUTH_URL', origin)
    vi.stubEnv('AUTH_ALLOW_LOCAL_ACCOUNT_CREATION', 'true')
    const localAuth = createTestAuth(() => undefined)

    expect((await localAuth.handler(signUp('local@example.test'))).status).toBe(
      200,
    )

    vi.stubEnv('NODE_ENV', 'production')
    const productionAuth = createTestAuth(() => undefined)
    expect(
      (await productionAuth.handler(signUp('production@example.test'))).status,
    ).toBe(403)

    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('BETTER_AUTH_URL', 'https://preview.example.test')
    const remoteAuth = createTestAuth(() => undefined)
    expect((await remoteAuth.handler(signUp('remote@example.test'))).status).toBe(
      403,
    )
  })
})
