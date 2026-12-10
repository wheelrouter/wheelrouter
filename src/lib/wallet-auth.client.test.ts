// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hexToString, type Hex } from 'viem'
const mocks = vi.hoisted(() => ({ nonce: vi.fn(), verify: vi.fn(), notify: vi.fn() }))
vi.mock('./auth-client', () => ({ authClient: { siwe: { nonce: mocks.nonce, verify: mocks.verify }, $store: { notify: mocks.notify } } }))
import { signInWithMetaMask } from './wallet-auth.client'

const address = '0x0000000000000000000000000000000000000001'
beforeEach(() => {
  vi.clearAllMocks()
  mocks.nonce.mockResolvedValue({ data: { nonce: 'abcdefgh12345678' } })
  mocks.verify.mockResolvedValue({ data: { success: true } })
})
afterEach(() => { Reflect.deleteProperty(window, 'ethereum') })
describe('MetaMask client', () => {
  it('reuses an authorized account instead of issuing another blocked connection request', async () => {
    const request = vi.fn(async ({ method }: { method: string }) => {
      if (method === 'eth_accounts') return [address]
      if (method === 'eth_requestAccounts') throw { code: -32002 }
      if (method === 'personal_sign') return '0xsigned'
      throw new Error(`Unexpected request ${method}`)
    })
    Object.assign(window, { ethereum: { isMetaMask: true, request } })
    await expect(signInWithMetaMask()).resolves.toBeUndefined()
    expect(request.mock.calls.map(([input]) => input.method)).toEqual(['eth_accounts', 'personal_sign'])
    expect(mocks.verify).toHaveBeenCalledOnce()
  })
  it('shares one wallet login when concurrent callers would otherwise create pending requests', async () => {
    let resolveAccounts!: (accounts: string[]) => void
    const accounts = new Promise<string[]>(resolve => { resolveAccounts = resolve })
    let connecting = false
    const request = vi.fn(async ({ method }: { method: string }) => {
      if (method === 'eth_accounts') return []
      if (method === 'eth_requestAccounts') {
        if (connecting) throw { code: -32002 }
        connecting = true
        return accounts
      }
      return '0xsigned'
    })
    Object.assign(window, { ethereum: { isMetaMask: true, request } })
    const first = signInWithMetaMask()
    const second = signInWithMetaMask()
    const outcomes = Promise.allSettled([first, second])
    await Promise.resolve()
    await Promise.resolve()
    resolveAccounts([address])
    expect(await outcomes).toEqual([
      { status: 'fulfilled', value: undefined }, { status: 'fulfilled', value: undefined },
    ])
    expect(request.mock.calls.filter(([input]) => input.method === 'eth_requestAccounts')).toHaveLength(1)
    expect(mocks.nonce).toHaveBeenCalledOnce()
    expect(mocks.verify).toHaveBeenCalledOnce()
  })
  it('requests an account and login signature, never a transaction', async () => {
    const request = vi.fn(async ({ method }: { method: string }) => method === 'eth_accounts' ? [] : method === 'eth_requestAccounts' ? [address] : '0xsigned')
    Object.assign(window, { ethereum: { isMetaMask: true, request } })
    await signInWithMetaMask()
    expect(request.mock.calls.map(([input]) => input.method)).toEqual(['eth_accounts', 'eth_requestAccounts', 'personal_sign'])
    expect(mocks.verify.mock.calls[0][0]).toMatchObject({ walletAddress: address, chainId: 1, signature: '0xsigned' })
    const input = request.mock.calls[2][0] as { method: string; params?: unknown[] }
    expect(hexToString(input.params![0] as Hex)).toContain('Sign in to WheelRouter. This does not authorize any transaction.')
    expect(mocks.verify.mock.calls[0][0].message).toContain(`URI: ${window.location.origin}`)
    expect(mocks.notify).toHaveBeenCalledWith('$sessionSignal')
  })
  it('handles wallet cancellation without verifying or claiming success', async () => {
    Object.assign(window, { ethereum: { isMetaMask: true, request: vi.fn().mockRejectedValue({ code: 4001 }) } })
    await expect(signInWithMetaMask()).rejects.toMatchObject({ reason: 'rejected' })
    expect(mocks.verify).not.toHaveBeenCalled()
    expect(mocks.notify).not.toHaveBeenCalled()
  })
  it('does not sign when a challenge could not be issued', async () => {
    const request = vi.fn().mockResolvedValue([address])
    Object.assign(window, { ethereum: { isMetaMask: true, request } })
    mocks.nonce.mockResolvedValue({ error: { message: 'Unavailable' } })
    await expect(signInWithMetaMask()).rejects.toMatchObject({ reason: 'failed' })
    expect(request).toHaveBeenCalledOnce()
  })
  it('discovers MetaMask with EIP-6963 when multiple wallets are installed', async () => {
    const provider = { request: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([address]).mockResolvedValueOnce('0xsigned') }
    const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: { info: { rdns: 'io.metamask' }, provider } }))
    window.addEventListener('eip6963:requestProvider', announce)
    try { await signInWithMetaMask(); expect(mocks.verify).toHaveBeenCalledOnce() }
    finally { window.removeEventListener('eip6963:requestProvider', announce) }
  })
  it('does not sign or retry a genuinely pending connection, then allows an explicit retry', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce({ code: -32002 })
      .mockResolvedValueOnce([])
    Object.assign(window, { ethereum: { isMetaMask: true, request } })
    await expect(signInWithMetaMask()).rejects.toMatchObject({ reason: 'pending' })
    expect(request.mock.calls.map(([input]) => input.method)).toEqual(['eth_accounts', 'eth_requestAccounts', 'eth_accounts'])
    expect(mocks.nonce).not.toHaveBeenCalled()
    expect(mocks.verify).not.toHaveBeenCalled()
    request.mockResolvedValueOnce([address]).mockResolvedValueOnce('0xsigned')
    await expect(signInWithMetaMask()).resolves.toBeUndefined()
    expect(mocks.verify).toHaveBeenCalledOnce()
  })
  it('recovers if the pending connection was approved without issuing another connection request', async () => {
    const request = vi.fn().mockResolvedValueOnce([])
      .mockRejectedValueOnce({ code: -32002 }).mockResolvedValueOnce([address])
      .mockResolvedValueOnce('0xsigned')
    Object.assign(window, { ethereum: { isMetaMask: true, request } })
    await signInWithMetaMask()
    expect(request.mock.calls.map(([input]) => input.method)).toEqual(['eth_accounts', 'eth_requestAccounts', 'eth_accounts', 'personal_sign'])
  })
  it('never retries or verifies a pending signature request', async () => {
    const request = vi.fn().mockResolvedValueOnce([address])
      .mockRejectedValueOnce({ data: { originalError: { code: -32002 } } })
    Object.assign(window, { ethereum: { isMetaMask: true, request } })
    await expect(signInWithMetaMask()).rejects.toMatchObject({ reason: 'pending' })
    expect(request.mock.calls.map(([input]) => input.method)).toEqual(['eth_accounts', 'personal_sign'])
    expect(mocks.verify).not.toHaveBeenCalled()
    expect(mocks.notify).not.toHaveBeenCalled()
  })
  it('supports an older provider that explicitly rejects the read-only method', async () => {
    const request = vi.fn().mockRejectedValueOnce({ code: -32601 })
      .mockResolvedValueOnce([address]).mockResolvedValueOnce('0xsigned')
    Object.assign(window, { ethereum: { isMetaMask: true, request } })
    await signInWithMetaMask()
    expect(mocks.verify).toHaveBeenCalledOnce()
  })
})
