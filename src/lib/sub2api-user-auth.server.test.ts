import { describe, expect, it, vi } from 'vitest'

import {
  handleSub2ApiLoginRequest,
  handleSub2ApiLogoutRequest,
  handleSub2ApiSessionRequest,
  handleSub2ApiTwoFactorRequest,
} from './sub2api-user-auth.server'

const env = {
  SUB2API_USER_API_BASE_URL: 'http://127.0.0.1:8088/api/v1',
  SUB2API_SESSION_SECRET: 'test-only-session-secret-at-least-32-bytes',
}
const user = {
  id: 7,
  email: 'person@example.com',
  username: 'person',
  role: 'user',
  balance: 12.5,
  concurrency: 3,
  status: 'active',
  allowed_groups: [1, 2],
}

function request(
  path: string,
  options: { body?: unknown; cookie?: string; method?: string; origin?: string } = {},
) {
  const origin = options.origin ?? 'http://localhost:3000'
  return new Request(`${origin}${path}`, {
    method: options.method ?? 'POST',
    headers: {
      ...(options.method === 'GET' ? {} : { origin }),
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
}

function envelope(data: unknown, init?: ResponseInit) {
  return Response.json({ code: 0, message: 'success', data }, init)
}

async function createSessionCookie() {
  const response = await handleSub2ApiLoginRequest(
    request('/api/product/auth/login', {
      body: { email: 'person@example.com', password: 'correct horse' },
    }),
    {
      env,
      fetch: vi.fn(async () =>
        envelope({
          access_token: 'access-token',
          refresh_token: 'refresh-token',
          expires_in: 900,
          token_type: 'Bearer',
          user,
        }),
      ),
    },
  )
  return response.headers.getSetCookie()[0].split(';')[0]
}

describe('sub2api user auth BFF', () => {
  it('logs in through the server and keeps both core tokens out of the JSON body', async () => {
    const fetchMock = vi.fn(async () =>
      envelope({
        access_token: 'access-token',
        refresh_token: 'refresh-token',
        expires_in: 900,
        token_type: 'Bearer',
        user,
      }),
    )

    const response = await handleSub2ApiLoginRequest(
      request('/api/product/auth/login', {
        body: { email: ' PERSON@example.com ', password: 'correct horse' },
      }),
      { env, fetch: fetchMock },
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      authenticated: true,
      user: {
        id: 7,
        email: 'person@example.com',
        username: 'person',
        role: 'user',
        balance: 12.5,
        concurrency: 3,
        status: 'active',
        allowedGroups: [1, 2],
      },
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:8088/api/v1/auth/login',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'person@example.com', password: 'correct horse' }),
        redirect: 'error',
      }),
    )
    const cookies = response.headers.getSetCookie().join('\n')
    expect(cookies).toContain('agw_core_session=')
    expect(cookies).not.toContain('access-token')
    expect(cookies).not.toContain('refresh-token')
    expect(cookies).toContain('HttpOnly')
    expect(cookies).not.toContain('Secure')
    expect(cookies).toContain('agw_core_2fa=;')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('vary')).toBe('Cookie')
    expect(JSON.stringify(await (await handleSub2ApiSessionRequest(
      request('/api/product/auth/session', { method: 'GET' }),
      { env, fetch: fetchMock },
    )).json())).not.toContain('access-token')
  })

  it('rejects cross-origin login before sending credentials upstream', async () => {
    const fetchMock = vi.fn()
    const incoming = request('/api/product/auth/login', {
      body: { email: 'person@example.com', password: 'secret' },
    })
    incoming.headers.set('origin', 'https://attacker.example')

    const response = await handleSub2ApiLoginRequest(incoming, { env, fetch: fetchMock })

    expect(response.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reads the current user with the access token from an HttpOnly cookie', async () => {
    const fetchMock = vi.fn(async () => envelope({ ...user, run_mode: 'standard' }))
    const cookie = await createSessionCookie()
    const response = await handleSub2ApiSessionRequest(
      request('/api/product/auth/session', {
        method: 'GET',
        cookie: `theme=dark; ${cookie}`,
      }),
      { env, fetch: fetchMock },
    )

    expect(response.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:8088/api/v1/auth/me',
      expect.objectContaining({ headers: expect.objectContaining({ authorization: 'Bearer access-token' }) }),
    )
    expect((await response.json()).user).toMatchObject({ id: 7, runMode: 'standard' })
  })

  it('clears local cookies even when core logout cannot be reached', async () => {
    const cookie = await createSessionCookie()
    const response = await handleSub2ApiLogoutRequest(
      request('/api/product/auth/logout', { cookie }),
      { env, fetch: vi.fn(async () => { throw new Error('offline') }) },
    )

    expect(response.status).toBe(200)
    const cookies = response.headers.getSetCookie().join('\n')
    expect(cookies).toContain('agw_core_session=')
    expect(cookies).toContain('agw_core_2fa=')
    expect(cookies).toContain('Max-Age=0')
  })

  it('fails closed for an unsafe user API URL', async () => {
    const fetchMock = vi.fn()
    const response = await handleSub2ApiLoginRequest(
      request('/api/product/auth/login', {
        body: { email: 'person@example.com', password: 'secret' },
      }),
      {
        env: { SUB2API_USER_API_BASE_URL: 'http://public.example/api/v1' },
        fetch: fetchMock,
      },
    )

    expect(response.status).toBe(503)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not establish a session when core omits its refresh token', async () => {
    const response = await handleSub2ApiLoginRequest(
      request('/api/product/auth/login', {
        body: { email: 'person@example.com', password: 'secret' },
      }),
      {
        env,
        fetch: vi.fn(async () =>
          envelope({ access_token: 'access-only', expires_in: 900, token_type: 'Bearer', user }),
        ),
      },
    )

    expect(response.status).toBe(502)
    expect(response.headers.getSetCookie()).toHaveLength(0)
  })

  it('keeps the upstream 2FA token in a short-lived encrypted cookie', async () => {
    const response = await handleSub2ApiLoginRequest(
      request('/api/product/auth/login', {
        body: { email: 'person@example.com', password: 'secret' },
      }),
      {
        env,
        fetch: vi.fn(async () =>
          envelope({
            requires_2fa: true,
            temp_token: 'private-two-factor-token',
            user_email_masked: 'p***@example.com',
          }),
        ),
      },
    )

    expect(response.status).toBe(202)
    expect(await response.json()).toEqual({
      authenticated: false,
      requiresTwoFactor: true,
      emailHint: 'p***@example.com',
    })
    const cookie = response.headers.getSetCookie()[0]
    expect(cookie).toContain('agw_core_2fa=')
    expect(cookie).toContain('Max-Age=300')
    expect(cookie).not.toContain('private-two-factor-token')
  })

  it('completes a 2FA challenge without returning either core token', async () => {
    const challenge = await handleSub2ApiLoginRequest(
      request('/api/product/auth/login', {
        body: { email: 'person@example.com', password: 'secret' },
      }),
      {
        env,
        fetch: vi.fn(async () =>
          envelope({ requires_2fa: true, temp_token: 'private-two-factor-token' }),
        ),
      },
    )
    const challengeCookie = challenge.headers.getSetCookie()[0].split(';')[0]
    const fetchMock = vi.fn(async () =>
      envelope({
        access_token: 'access-token',
        refresh_token: 'refresh-token',
        expires_in: 900,
        token_type: 'Bearer',
        user,
      }),
    )

    const response = await handleSub2ApiTwoFactorRequest(
      request('/api/product/auth/two-factor', {
        body: { code: '123456' },
        cookie: challengeCookie,
      }),
      { env, fetch: fetchMock },
    )

    expect(response.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:8088/api/v1/auth/login/2fa',
      expect.objectContaining({
        body: JSON.stringify({ temp_token: 'private-two-factor-token', totp_code: '123456' }),
      }),
    )
    expect(JSON.stringify(await response.json())).not.toMatch(/access-token|refresh-token/)
    const cookies = response.headers.getSetCookie().join('\n')
    expect(cookies).toContain('agw_core_session=')
    expect(cookies).toContain('agw_core_2fa=;')
  })

  it('uses a __Host cookie with Secure on HTTPS', async () => {
    const response = await handleSub2ApiLoginRequest(
      request('/api/product/auth/login', {
        body: { email: 'person@example.com', password: 'secret' },
        origin: 'https://gateway.example',
      }),
      {
        env,
        fetch: vi.fn(async () =>
          envelope({
            access_token: 'access-token',
            refresh_token: 'refresh-token',
            expires_in: 900,
            token_type: 'Bearer',
            user,
          }),
        ),
      },
    )

    expect(response.headers.getSetCookie()[0]).toMatch(
      /^__Host-agw_core_session=.*; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=/,
    )
  })

  it('bounds a stalled core request and does not leak the submitted password', async () => {
    const fetchMock = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
        }),
    )
    const response = await handleSub2ApiLoginRequest(
      request('/api/product/auth/login', {
        body: { email: 'person@example.com', password: 'private-password' },
      }),
      { env, fetch: fetchMock as typeof fetch, timeoutMs: 5 },
    )

    expect(response.status).toBe(502)
    expect(JSON.stringify(await response.json())).not.toContain('private-password')
  })

  it('clears an expired access session after a definite core 401', async () => {
    const cookie = await createSessionCookie()
    const response = await handleSub2ApiSessionRequest(
      request('/api/product/auth/session', { method: 'GET', cookie }),
      {
        env,
        fetch: vi.fn(async () =>
          Response.json({ code: 'TOKEN_EXPIRED', message: 'expired' }, { status: 401 }),
        ),
      },
    )

    expect(response.status).toBe(401)
    expect(response.headers.getSetCookie()[0]).toContain('Max-Age=0')
  })
})
