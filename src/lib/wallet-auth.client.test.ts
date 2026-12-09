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
  it('requests an account and login signature, never a transaction', async () => {
    const request = vi.fn(async ({ method }: { method: string }) => method === 'eth_requestAccounts' ? [address] : '0xsigned')
    Object.assign(window, { ethereum: { isMetaMask: true, request } })
    await signInWithMetaMask()
    expect(request.mock.calls.map(([input]) => input.method)).toEqual(['eth_requestAccounts', 'personal_sign'])
    expect(mocks.verify.mock.calls[0][0]).toMatchObject({ walletAddress: address, chainId: 1, signature: '0xsigned' })
    const input = request.mock.calls[1][0] as { method: string; params?: unknown[] }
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
    const provider = { request: vi.fn().mockResolvedValueOnce([address]).mockResolvedValueOnce('0xsigned') }
    const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: { info: { rdns: 'io.metamask' }, provider } }))
    window.addEventListener('eip6963:requestProvider', announce)
    try { await signInWithMetaMask(); expect(mocks.verify).toHaveBeenCalledOnce() }
    finally { window.removeEventListener('eip6963:requestProvider', announce) }
  })
})
