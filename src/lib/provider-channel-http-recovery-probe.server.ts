import { isManagedProviderChannelProvider } from '#/lib/ai/provider-channel-provider-policy'

const ANTHROPIC_VERSION = '2023-06-01'
const MAX_BASE_URL_LENGTH = 2_048
const MAX_CREDENTIAL_LENGTH = 16_384

export type ProviderChannelRecoveryFetch = (
  input: string | URL,
  init?: RequestInit,
) => Promise<{
  ok: boolean
  body?: Pick<ReadableStream, 'cancel'> | null
}>

export type ManagedProviderChannelHttpRecoveryProbeInput = {
  baseUrl: unknown
  credential: unknown
  provider: unknown
  signal: AbortSignal
}

/**
 * Performs a read-only provider health probe. The caller owns timeouts and
 * injects fetch so this boundary cannot silently choose a network transport.
 */
export async function probeManagedProviderChannelHttpRecovery(
  input: ManagedProviderChannelHttpRecoveryProbeInput,
  fetchImpl: ProviderChannelRecoveryFetch,
): Promise<boolean> {
  if (!isManagedProviderChannelProvider(input.provider)) return false
  if (input.signal.aborted) return false

  const credential = readCredential(input.credential)
  const baseUrl = readSafeBaseUrl(input.baseUrl)
  if (!credential || !baseUrl) return false

  const probeUrl = toProbeUrl(input.provider, baseUrl)
  const headers: Record<string, string> = input.provider === 'anthropic'
    ? {
        accept: 'application/json',
        'anthropic-version': ANTHROPIC_VERSION,
        'x-api-key': credential,
      }
    : {
        accept: 'application/json',
        authorization: `Bearer ${credential}`,
      }

  try {
    const response = await fetchImpl(probeUrl, {
      headers,
      method: 'GET',
      redirect: 'error',
      signal: input.signal,
    })
    try {
      return !input.signal.aborted && response.ok === true
    } finally {
      // Health uses status only. Release unread model lists even after timeout;
      // an uncooperative cleanup must not hold a scheduler slot or leak errors.
      try {
        void response.body?.cancel().catch(() => undefined)
      } catch {
        // Best-effort cleanup must not change the status-derived health result.
      }
    }
  } catch {
    return false
  }
}

function readCredential(input: unknown): string | null {
  return typeof input === 'string' &&
    input.length > 0 && input.length <= MAX_CREDENTIAL_LENGTH &&
    !/[\r\n]/.test(input)
    ? input
    : null
}

function readSafeBaseUrl(input: unknown): URL | null {
  if (typeof input !== 'string' || input.length === 0 || input.length > MAX_BASE_URL_LENGTH) {
    return null
  }
  try {
    const url = new URL(input)
    return url.protocol === 'https:' &&
      Boolean(url.hostname) &&
      !url.username && !url.password && !url.search && !url.hash
      ? url
      : null
  } catch {
    return null
  }
}

function toProbeUrl(provider: string, baseUrl: URL): URL {
  const url = new URL(baseUrl)
  const path = url.pathname.replace(/\/+$/, '')

  if (provider === 'anthropic') {
    url.pathname = path.endsWith('/v1')
      ? `${path}/models`
      : `${path}/v1/models`
  } else {
    url.pathname = `${path}/models`
  }
  return url
}
