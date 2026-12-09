import { describe, expect, it, vi } from 'vitest'

import { createSub2ApiUserAuthClient, Sub2ApiAuthError } from './sub2api-user-auth'

describe('sub2api user auth client', () => {
  it('uses same-origin BFF endpoints and never stores or receives core tokens', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        authenticated: true,
        user: {
          id: 1,
          email: 'person@example.com',
          username: 'person',
          role: 'user',
          balance: 0,
          concurrency: 5,
          status: 'active',
          allowedGroups: null,
        },
      }),
    )
    const client = createSub2ApiUserAuthClient(fetchMock)

    const result = await client.login('person@example.com', 'password')

    expect(result.authenticated).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/product/auth/login',
      expect.objectContaining({ credentials: 'same-origin', method: 'POST' }),
    )
    expect(JSON.stringify(result)).not.toMatch(/access_token|refresh_token/)
  })

  it('returns the explicit two-factor continuation state', async () => {
    const client = createSub2ApiUserAuthClient(
      vi.fn(async () =>
        Response.json(
          { authenticated: false, requiresTwoFactor: true, emailHint: 'p***@example.com' },
          { status: 202 },
        ),
      ),
    )

    await expect(client.login('person@example.com', 'password')).resolves.toMatchObject({
      requiresTwoFactor: true,
    })
  })

  it('normalizes BFF errors for UI consumers', async () => {
    const client = createSub2ApiUserAuthClient(
      vi.fn(async () =>
        Response.json({ code: 'invalid_credentials', error: 'Invalid email or password.' }, { status: 401 }),
      ),
    )

    await expect(client.login('person@example.com', 'wrong')).rejects.toEqual(
      new Sub2ApiAuthError('invalid_credentials', 'Invalid email or password.', 401),
    )
  })

  it('links only the two server-authenticated sessions without sending identity ids', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        linked: true,
        alreadyLinked: false,
        coreUser: { id: 41, email: 'person@example.com' },
      }),
    )
    const client = createSub2ApiUserAuthClient(fetchMock)

    await expect(client.linkCurrentUser()).resolves.toMatchObject({ linked: true })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/product/auth/link',
      expect.objectContaining({
        body: undefined,
        credentials: 'same-origin',
        method: 'POST',
      }),
    )
  })

  it('reads the durable link status through the same-origin BFF', async () => {
    const fetchMock = vi.fn(async () => Response.json({ linked: false }))
    const client = createSub2ApiUserAuthClient(fetchMock)

    await expect(client.getLinkStatus()).resolves.toEqual({ linked: false })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/product/auth/link',
      { credentials: 'same-origin' },
    )
  })

  it('reads the live core account summary without receiving credentials', async () => {
    const fetchMock = vi.fn(async () => Response.json({
      connected: true,
      source: 'sub2api',
      capturedAt: '2026-09-16T15:00:00.000Z',
      account: {
        id: 41,
        email: 'person@example.com',
        status: 'active',
        balance: 12.5,
        concurrency: 5,
        allowedGroups: [1],
      },
    }))
    const client = createSub2ApiUserAuthClient(fetchMock)

    const summary = await client.getAccountSummary()

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/product/account/summary',
      { credentials: 'same-origin' },
    )
    expect(JSON.stringify(summary)).not.toMatch(/access_token|refresh_token/)
  })
})
