// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseSiweMessage } from 'viem/siwe'

const address = '0x0000000000000000000000000000000000000001'

beforeEach(() => {
  vi.resetModules()
  for (const key of [
    'BETTER_AUTH_URL',
    'NEXT_PUBLIC_BETTER_AUTH_URL',
    'PUBLIC_BETTER_AUTH_URL',
    'NUXT_PUBLIC_BETTER_AUTH_URL',
    'NUXT_PUBLIC_AUTH_URL',
    'BASE_URL',
  ])
    vi.stubEnv(key, '')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('MetaMask browser-origin request contract', () => {
  it.each(['http://localhost:3000', 'http://127.0.0.1:3000'])(
    'keeps nonce, SIWE message, and verify on the browser origin %s',
    async (origin) => {
      const walletRequest = vi.fn(async ({ method }: { method: string }) =>
        method === 'eth_accounts' ? [] : method === 'eth_requestAccounts' ? [address] : '0xfixture-signature',
      )
      const actualWindow = window
      vi.stubGlobal(
        'window',
        new Proxy(actualWindow, {
          get(target, property) {
            if (property === 'location') return new URL(`${origin}/register`)
            if (property === 'ethereum')
              return { isMetaMask: true, request: walletRequest }
            return Reflect.get(target, property, target)
          },
        }),
      )
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation(async (url) =>
          String(url).endsWith('/siwe/nonce')
            ? Response.json({ nonce: 'abcdefgh12345678' })
            : Response.json({ success: true }),
        )
      vi.stubGlobal('fetch', fetchMock)
      const { signInWithMetaMask } = await import('./wallet-auth.client')
      await signInWithMetaMask()
      expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
        `${origin}/api/auth/siwe/nonce`,
        `${origin}/api/auth/siwe/verify`,
      ])
      const verify = JSON.parse(String(fetchMock.mock.calls[1][1]?.body))
      expect(parseSiweMessage(verify.message)).toMatchObject({
        domain: new URL(origin).host,
        uri: origin,
        address,
        chainId: 1,
      })
      expect(walletRequest.mock.calls.map(([input]) => input.method)).toEqual([
        'eth_accounts',
        'eth_requestAccounts',
        'personal_sign',
      ])
    },
  )

  it('surfaces Invalid origin from nonce without requesting a wallet signature', async () => {
    const actualWindow = window
    const walletRequest = vi.fn().mockResolvedValue([address])
    vi.stubGlobal(
      'window',
      new Proxy(actualWindow, {
        get(target, property) {
          if (property === 'location')
            return new URL('http://localhost:3000/register')
          if (property === 'ethereum')
            return { isMetaMask: true, request: walletRequest }
          return Reflect.get(target, property, target)
        },
      }),
    )
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json(
          { code: 'INVALID_ORIGIN', message: 'Invalid origin' },
          { status: 403 },
        ),
      )
    vi.stubGlobal('fetch', fetchMock)
    const { signInWithMetaMask } = await import('./wallet-auth.client')
    await expect(signInWithMetaMask()).rejects.toMatchObject({
      reason: 'failed',
      message: 'Invalid origin',
    })
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'http://localhost:3000/api/auth/siwe/nonce',
    )
    expect(walletRequest.mock.calls.map(([input]) => input.method)).toEqual([
      'eth_accounts',
    ])
  })
})
