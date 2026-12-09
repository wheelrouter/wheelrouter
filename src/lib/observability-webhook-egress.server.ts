import { lookup } from 'node:dns/promises'
import { request as httpsRequest } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { isWorkerRequestContext } from '#/lib/background-tasks.server'
import { postWorkerWebhookToPublicHost, resolveWorkerWebhookAddresses } from '#/lib/observability-worker-transport.server'

import { isPublicAppVerificationAddress, parseAppVerificationUrl } from '#/lib/app-verification'

type PublicAddress = { address: string; family: 4 | 6 }
export type WebhookEgressErrorCode =
  | 'dns_lookup_failed'
  | 'dns_rejected'
  | 'http_rejected'
  | 'request_aborted'
  | 'ssrf_rejected'
  | 'transport_failed'
  | 'url_rejected'

const webhookEgressErrorMessages: Record<WebhookEgressErrorCode, string> = {
  dns_lookup_failed: 'Webhook destination DNS lookup failed.',
  dns_rejected: 'Webhook destination DNS response was rejected.',
  http_rejected: 'Webhook endpoint rejected the event.',
  request_aborted: 'Webhook delivery was aborted.',
  ssrf_rejected: 'Webhook destination is not public.',
  transport_failed: 'Webhook delivery failed.',
  url_rejected: 'Webhook destination URL was rejected.',
}

export class WebhookEgressError extends Error {
  readonly code: WebhookEgressErrorCode
  readonly status?: number

  constructor(code: WebhookEgressErrorCode, options: { status?: number } = {}) {
    super(webhookEgressErrorMessages[code])
    this.name = 'WebhookEgressError'
    this.code = code
    this.status = options.status
  }
}

export type WebhookEgressDependencies = {
  lookupAddresses: (hostname: string) => Promise<Array<PublicAddress>>
  post: (url: URL, address: PublicAddress, headers: Record<string, string>, body: string, signal: AbortSignal) => Promise<number>
}

const globalIpv6 = new BlockList()
globalIpv6.addSubnet('2000::', 3, 'ipv6')
const specialIpv6 = new BlockList()
specialIpv6.addSubnet('2001::', 23, 'ipv6')
specialIpv6.addSubnet('2002::', 16, 'ipv6')
specialIpv6.addSubnet('3fff::', 20, 'ipv6')

export function isPublicWebhookAddress(address: string): boolean {
  if (!isPublicAppVerificationAddress(address)) return false
  if (isIP(address) === 4) return !address.startsWith('192.88.99.')
  // Exclude transition/translation mechanisms as well as special-use ranges.
  return globalIpv6.check(address, 'ipv6') && !specialIpv6.check(address, 'ipv6')
}

export function parsePublicWebhookUrl(input: unknown): URL | null {
  if (typeof input !== 'string' || !parseAppVerificationUrl(input)) return null
  const url = new URL(input)
  const hostname = url.hostname.replace(/^\[|\]$/g, '')
  if (isIP(hostname) && !isPublicWebhookAddress(hostname)) return null
  url.hash = ''
  return url
}

const defaultDependencies: WebhookEgressDependencies = {
  lookupAddresses: async (hostname) => {
    const addresses = await lookup(hostname, { all: true, verbatim: true })
    return addresses.flatMap(({ address, family }) =>
      family === 4 || family === 6 ? [{ address, family }] : [],
    )
  },
  post: postToPinnedAddress,
}

/** Reject non-public DNS answers. Node pins IP; Workers enforce their socket proxy destination policy. */
export async function postPublicWebhook(
  input: { url: string; headers: Record<string, string>; body: string; signal: AbortSignal },
  dependencies: WebhookEgressDependencies = isWorkerRequestContext()
    ? { lookupAddresses: resolveWorkerWebhookAddresses, post: postWorkerWebhookToPublicHost }
    : defaultDependencies,
): Promise<void> {
  const parsed = classifyPublicWebhookUrl(input.url)
  if (!parsed.url) throw new WebhookEgressError(parsed.code)
  const url = parsed.url
  const hostname = url.hostname.replace(/^\[|\]$/g, '')
  const family = isIP(hostname)
  let addresses: Array<PublicAddress>
  try {
    addresses = family === 4 || family === 6
      ? [{ address: hostname, family }]
      : await abortableLookup(dependencies.lookupAddresses(hostname), input.signal)
  } catch (error) {
    if (error instanceof WebhookEgressError) throw error
    throw new WebhookEgressError('dns_lookup_failed')
  }
  if (!addresses.length || addresses.some(({ address }) => !isPublicWebhookAddress(address))) {
    throw new WebhookEgressError('dns_rejected')
  }
  if (input.signal.aborted) throw new WebhookEgressError('request_aborted')
  const headers = Object.fromEntries(Object.entries(input.headers).filter(([name]) =>
    !/^(host|connection|content-length|transfer-encoding|upgrade|proxy-.*)$/i.test(name),
  ))
  let status: number
  try {
    status = await dependencies.post(url, addresses[0], headers, input.body, input.signal)
  } catch {
    throw new WebhookEgressError(input.signal.aborted ? 'request_aborted' : 'transport_failed')
  }
  // No redirect is ever followed: neither metadata nor authorization headers
  // may be forwarded to a different (potentially private) destination.
  if (status < 200 || status >= 300) {
    throw new WebhookEgressError('http_rejected', { status })
  }
}

function abortableLookup<T>(lookupResult: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new WebhookEgressError('request_aborted'))
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
    lookupResult.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

function classifyPublicWebhookUrl(input: unknown):
  | { url: URL; code?: never }
  | { url?: never; code: 'ssrf_rejected' | 'url_rejected' } {
  if (typeof input !== 'string') return { code: 'url_rejected' }

  let candidate: URL
  try {
    candidate = new URL(input)
  } catch {
    return { code: 'url_rejected' }
  }

  const hostname = candidate.hostname.replace(/^\[|\]$/g, '')
  if (
    hostname.toLowerCase() === 'localhost' ||
    hostname.toLowerCase().endsWith('.localhost') ||
    (isIP(hostname) !== 0 && !isPublicWebhookAddress(hostname))
  ) {
    return { code: 'ssrf_rejected' }
  }

  const url = parsePublicWebhookUrl(input)
  return url ? { url } : { code: 'url_rejected' }
}

function postToPinnedAddress(url: URL, address: PublicAddress, headers: Record<string, string>, body: string, signal: AbortSignal): Promise<number> {
  return new Promise((resolve, reject) => {
    const hostname = url.hostname.replace(/^\[|\]$/g, '')
    const request = httpsRequest(url, {
      // Connect to the validated IP directly; a second DNS lookup cannot rebind
      // the host. TLS authenticates the original hostname and Host stays fixed.
      hostname: address.address,
      family: address.family,
      servername: isIP(hostname) ? undefined : hostname,
      headers: { ...headers, host: url.host },
      method: 'POST',
      agent: false,
      signal,
    }, (response) => {
      resolve(response.statusCode ?? 0)
      // We only need the status, never buffer an untrusted response body.
      response.destroy()
    })
    request.once('error', reject)
    request.end(body)
  })
}
