import { createSiweMessage } from 'viem/siwe'
import { getAddress, stringToHex } from 'viem'
import { authClient } from './auth-client'

type EthereumProvider = { isMetaMask?: boolean; providers?: EthereumProvider[]; request(input: { method: string; params?: unknown[] }): Promise<unknown> }
type ProviderAnnouncement = CustomEvent<{ info: { rdns: string }; provider: EthereumProvider }>

export class WalletSignInError extends Error {
  constructor(public readonly reason: 'missing' | 'rejected' | 'pending' | 'failed', message?: string) { super(message ?? reason) }
}

async function getMetaMask(): Promise<EthereumProvider> {
  const injected = (window as Window & { ethereum?: EthereumProvider }).ethereum
  const legacy = injected?.providers?.find(provider => provider.isMetaMask) ?? (injected?.isMetaMask ? injected : undefined)
  if (legacy) return legacy
  return new Promise((resolve, reject) => {
    const listener = (event: Event) => {
      const detail = (event as ProviderAnnouncement).detail
      if (detail?.info?.rdns === 'io.metamask' && typeof detail.provider?.request === 'function') {
        cleanup(); resolve(detail.provider)
      }
    }
    const cleanup = () => { window.removeEventListener('eip6963:announceProvider', listener); clearTimeout(timer) }
    const timer = setTimeout(() => { cleanup(); reject(new WalletSignInError('missing')) }, 500)
    window.addEventListener('eip6963:announceProvider', listener)
    window.dispatchEvent(new Event('eip6963:requestProvider'))
  })
}

let activeSignIn: Promise<void> | undefined

export function signInWithMetaMask(): Promise<void> {
  // Dialogs can remount while an extension approval is open. Keep one login
  // flow for this page instead of competing for a second wallet request.
  if (activeSignIn) return activeSignIn
  activeSignIn = performWalletSignIn().finally(() => { activeSignIn = undefined })
  return activeSignIn
}

function walletErrorCode(error: unknown): unknown {
  if (!error || typeof error !== 'object') return undefined
  if ('code' in error) return error.code
  if ('data' in error && error.data && typeof error.data === 'object'
    && 'originalError' in error.data) return walletErrorCode(error.data.originalError)
  return undefined
}

function hasAccounts(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0
    && value.every(account => typeof account === 'string')
}

async function readAuthorizedAccounts(provider: EthereumProvider): Promise<unknown> {
  try {
    return await provider.request({ method: 'eth_accounts' })
  } catch (error) {
    // Older injected providers may not implement the read-only probe.
    if ([-32601, 4200].includes(Number(walletErrorCode(error)))) return []
    throw error
  }
}

async function performWalletSignIn() {
  try {
    const provider = await getMetaMask()
    let accounts = await readAuthorizedAccounts(provider)
    if (!hasAccounts(accounts)) {
      try {
        accounts = await provider.request({ method: 'eth_requestAccounts' })
      } catch (error) {
        if (walletErrorCode(error) !== -32002) throw error
        // The other pending connect request may already have been approved.
        // Probe once; never loop or synthesize a signature/approval.
        accounts = await readAuthorizedAccounts(provider)
        if (!hasAccounts(accounts)) throw new WalletSignInError('pending')
      }
    }
    if (!hasAccounts(accounts)) throw new WalletSignInError('failed')
    const walletAddress = getAddress(accounts[0])
    const chainId = 1
    const challenge = await authClient.siwe.nonce({ walletAddress, chainId })
    if (challenge.error || !challenge.data?.nonce) throw new WalletSignInError('failed', challenge.error?.message)
    const issuedAt = new Date()
    const message = createSiweMessage({
      domain: window.location.host, address: walletAddress,
      statement: 'Sign in to WheelRouter. This does not authorize any transaction.',
      uri: window.location.origin, version: '1', chainId,
      nonce: challenge.data.nonce, issuedAt, expirationTime: new Date(issuedAt.getTime() + 300_000),
    })
    const signature = await provider.request({ method: 'personal_sign', params: [stringToHex(message), walletAddress] })
    if (typeof signature !== 'string') throw new WalletSignInError('failed')
    const verified = await authClient.siwe.verify({ message, signature, walletAddress, chainId })
    if (verified.error || !verified.data?.success) throw new WalletSignInError('failed', verified.error?.message)
    // The SIWE plugin does not invalidate mounted useSession consumers itself.
    authClient.$store.notify('$sessionSignal')
  } catch (error) {
    if (error instanceof WalletSignInError) throw error
    const code = walletErrorCode(error)
    throw new WalletSignInError(code === 4001 ? 'rejected' : code === -32002 ? 'pending' : 'failed')
  }
}
