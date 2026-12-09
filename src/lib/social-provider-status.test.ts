import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getRequestAuth: vi.fn(),
  request: new Request('https://wheelrouter.com/register'),
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({
    handler: (handler: () => Promise<unknown>) => handler,
  }),
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequest: () => mocks.request,
}))
vi.mock('#/lib/auth', () => ({ getRequestAuth: mocks.getRequestAuth }))

import { getRuntimeSocialProviders } from './social-provider-status'

beforeEach(() => vi.clearAllMocks())

describe('public runtime social provider discovery', () => {
  it('returns only configured provider names from the request auth instance', async () => {
    mocks.getRequestAuth.mockReturnValue({
      options: {
        socialProviders: {
          google: { clientId: 'fixture-id', clientSecret: 'fixture-secret' },
          github: undefined,
          unsupported: { clientSecret: 'fixture-secret' },
        },
      },
    })
    const result = await getRuntimeSocialProviders()
    expect(result).toEqual(['google'])
    expect(mocks.getRequestAuth).toHaveBeenCalledWith(mocks.request)
    expect(JSON.stringify(result)).not.toContain('fixture')
  })

  it('reports no providers when the backend has none configured', async () => {
    mocks.getRequestAuth.mockReturnValue({ options: {} })
    expect(await getRuntimeSocialProviders()).toEqual([])
  })

  it('propagates discovery failure instead of claiming a provider is enabled', async () => {
    mocks.getRequestAuth.mockImplementation(() => { throw new Error('Unavailable') })
    await expect(getRuntimeSocialProviders()).rejects.toThrow('Unavailable')
  })
})
