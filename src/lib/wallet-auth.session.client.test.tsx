// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'

beforeEach(() => vi.resetModules())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(window, 'ethereum')
})

describe('wallet sign-in session refresh', () => {
  it.each([true, false])('updates an already mounted session consumer only after verification succeeds (%s)', async succeeds => {
    let authenticated = false
    const requests: string[] = []
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async url => {
      const path = new URL(String(url)).pathname
      requests.push(path)
      if (path.endsWith('/siwe/nonce')) return Response.json({ nonce: 'abcdefgh12345678' })
      if (path.endsWith('/siwe/verify')) {
        authenticated = succeeds
        return succeeds
          ? Response.json({ success: true })
          : Response.json({ code: 'INVALID_SIGNATURE', message: 'Invalid signature' }, { status: 401 })
      }
      if (path.endsWith('/get-session')) return Response.json(authenticated ? {
        user: { id: 'fixture-user', name: 'Fixture' },
        session: { id: 'fixture-session', expiresAt: new Date(Date.now() + 100_000).toISOString() },
      } : null)
      throw new Error(`Unexpected fixture request: ${path}`)
    }))
    Object.assign(window, { ethereum: {
      isMetaMask: true,
      request: vi.fn(async ({ method }: { method: string }) => method === 'eth_requestAccounts'
        ? ['0x0000000000000000000000000000000000000001'] : '0xfixture'),
    } })
    // Use the installed Better Auth client and its real hook, not a mocked session.
    const { authClient } = await import('./auth-client')
    const { signInWithMetaMask } = await import('./wallet-auth.client')
    function Header() {
      const { data, isPending } = authClient.useSession()
      return <div>{isPending ? 'Loading' : data?.user ? 'Account' : 'Sign Up'}</div>
    }
    render(<Header />)
    await screen.findByText('Sign Up')
    if (succeeds) {
      await act(async () => { await signInWithMetaMask() })
      await screen.findByText('Account')
      expect(requests).toEqual(['/api/auth/get-session', '/api/auth/siwe/nonce', '/api/auth/siwe/verify', '/api/auth/get-session'])
    } else {
      await act(async () => { await expect(signInWithMetaMask()).rejects.toMatchObject({ reason: 'failed' }) })
      expect(screen.queryByText('Account')).toBeNull()
      expect(screen.getByText('Sign Up')).toBeTruthy()
      expect(requests).toEqual(['/api/auth/get-session', '/api/auth/siwe/nonce', '/api/auth/siwe/verify'])
    }
  })
})
