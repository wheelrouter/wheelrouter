import {
  attachProviderChannelAttemptAccountingEvidence,
  PROVIDER_CHANNEL_REJECTED_BEFORE_INFERENCE,
} from './provider-channel-attempt-accounting.server'

const claimKeys = [
  'channelId',
  'completionTokens',
  'outcome',
  'promptTokens',
  'provider',
  'status',
  'totalTokens',
  'upstreamCostMicroUsd',
] as const

export type ProviderChannelZeroCostCertificationStatus =
  | 'certified'
  | 'denied'
  | 'invalid_identity'
  | 'unsafe_response_status'
  | 'unsupported_provider'

export type ProviderChannelZeroCostCertificationResult = Readonly<{
  status: ProviderChannelZeroCostCertificationStatus
}>

export type ProviderChannelZeroCostCertifierInput = Readonly<{
  adapterEvidence: unknown
  channelId: string
  provider: string
  responseStatus: number
  signal?: AbortSignal
}>

export type ProviderChannelZeroCostCertificationInput = Readonly<{
  adapterEvidence: unknown
  channelId: string
  provider: string
  response: Response
  signal?: AbortSignal
}>

export type ProviderChannelZeroCostCertifier = (
  input: ProviderChannelZeroCostCertifierInput,
) => unknown | Promise<unknown>

export type ProviderChannelZeroCostCertifierRegistration = Readonly<{
  certifier: ProviderChannelZeroCostCertifier
  provider: string
}>

export type ProviderChannelZeroCostCertificationRegistry = Readonly<{
  certify(input: ProviderChannelZeroCostCertificationInput): Promise<ProviderChannelZeroCostCertificationResult>
  registrationCount: number
  supports(provider: string): boolean
}>

const results = {
  certified: Object.freeze({ status: 'certified' as const }),
  denied: Object.freeze({ status: 'denied' as const }),
  invalidIdentity: Object.freeze({ status: 'invalid_identity' as const }),
  unsafeStatus: Object.freeze({ status: 'unsafe_response_status' as const }),
  unsupportedProvider: Object.freeze({ status: 'unsupported_provider' as const }),
}

/**
 * Builds an isolated registry from explicitly injected provider certifiers.
 * No certifier is registered by default and this module never performs I/O.
 */
export function createProviderChannelZeroCostCertificationRegistry(
  registrations: readonly ProviderChannelZeroCostCertifierRegistration[] = [],
): ProviderChannelZeroCostCertificationRegistry {
  const certifiers = new Map<string, ProviderChannelZeroCostCertifier>()

  for (const registration of registrations) {
    const parsed = parseRegistration(registration)
    if (!parsed || certifiers.has(parsed.provider)) continue
    certifiers.set(parsed.provider, parsed.certifier)
  }

  return Object.freeze({
    async certify(input: ProviderChannelZeroCostCertificationInput) {
      if (!isValidProviderIdentity(input?.provider) || !isValidChannelId(input?.channelId)) {
        return results.invalidIdentity
      }

      const certifier = certifiers.get(input.provider)
      if (!certifier) return results.unsupportedProvider
      if (!(input.response instanceof Response)) return results.denied
      if (!isSafeFallbackStatus(input.response.status)) return results.unsafeStatus
      if (input.signal?.aborted) return results.denied

      let claim: unknown
      try {
        claim = await runCertifier(certifier, Object.freeze({
          adapterEvidence: input.adapterEvidence,
          channelId: input.channelId,
          provider: input.provider,
          responseStatus: input.response.status,
          ...(input.signal ? { signal: input.signal } : {}),
        }), input.signal)
      } catch {
        return results.denied
      }

      if (input.signal?.aborted) return results.denied
      if (!isExactCertificationClaim(claim, input)) return results.denied

      const attached = attachProviderChannelAttemptAccountingEvidence(
        input.response,
        {
          channelId: input.channelId,
          completionTokens: 0,
          outcome: PROVIDER_CHANNEL_REJECTED_BEFORE_INFERENCE,
          promptTokens: 0,
          totalTokens: 0,
          upstreamCostMicroUsd: 0,
        },
      )

      return attached ? results.certified : results.denied
    },
    registrationCount: certifiers.size,
    supports(provider: string) {
      return isValidProviderIdentity(provider) && certifiers.has(provider)
    },
  })
}

function isSafeFallbackStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599)
}

const abortedCertification = Symbol('aborted-certification')

async function runCertifier(
  certifier: ProviderChannelZeroCostCertifier,
  input: ProviderChannelZeroCostCertifierInput,
  signal: AbortSignal | undefined,
): Promise<unknown> {
  if (!signal) return certifier(input)
  if (signal.aborted) return abortedCertification

  return new Promise((resolve) => {
    let settled = false
    const finish = (value: unknown) => {
      if (settled) return
      settled = true
      signal.removeEventListener('abort', onAbort)
      resolve(value)
    }
    const onAbort = () => finish(abortedCertification)

    signal.addEventListener('abort', onAbort, { once: true })
    void Promise.resolve()
      .then(() => certifier(input))
      .then(finish, () => finish(abortedCertification))
  })
}

/** Production-safe default: provider adapters must opt in through injection. */
export const defaultProviderChannelZeroCostCertificationRegistry =
  createProviderChannelZeroCostCertificationRegistry()

function parseRegistration(
  input: unknown,
): ProviderChannelZeroCostCertifierRegistration | null {
  try {
    if (!isPlainObject(input)) return null
    const keys = Reflect.ownKeys(input)
    if (
      keys.length !== 2
      || !keys.includes('provider')
      || !keys.includes('certifier')
      || keys.some((key) => key !== 'provider' && key !== 'certifier')
    ) return null

    const provider = readDataProperty(input, 'provider')
    const certifier = readDataProperty(input, 'certifier')
    if (!isValidProviderIdentity(provider) || !isProviderCertifier(certifier)) return null
    return Object.freeze({ provider, certifier })
  } catch {
    return null
  }
}

function isExactCertificationClaim(
  claim: unknown,
  input: ProviderChannelZeroCostCertificationInput,
): boolean {
  try {
    if (!isPlainObject(claim)) return false
    const keys = Reflect.ownKeys(claim)
    if (
      keys.length !== claimKeys.length
      || keys.some((key) => typeof key !== 'string' || !claimKeys.includes(
        key as (typeof claimKeys)[number],
      ))
    ) return false

    const values = Object.create(null) as Record<string, unknown>
    for (const key of claimKeys) {
      values[key] = readDataProperty(claim, key)
    }

    // Structured cloning rejects reflective proxies that imitate data properties.
    structuredClone(claim)

    return values.provider === input.provider
      && values.channelId === input.channelId
      && values.status === input.response.status
      && values.outcome === PROVIDER_CHANNEL_REJECTED_BEFORE_INFERENCE
      && Object.is(values.promptTokens, 0)
      && Object.is(values.completionTokens, 0)
      && Object.is(values.totalTokens, 0)
      && Object.is(values.upstreamCostMicroUsd, 0)
  } catch {
    return false
  }
}

function readDataProperty(input: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(input, key)
  if (!descriptor || !('value' in descriptor)) throw new TypeError('invalid property')
  return descriptor.value
}

function isPlainObject(value: unknown): value is object {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function isValidProviderIdentity(value: unknown): value is string {
  return typeof value === 'string'
    && /^[a-z][a-z0-9-]{0,63}$/.test(value)
}

function isProviderCertifier(value: unknown): value is ProviderChannelZeroCostCertifier {
  return typeof value === 'function'
}

function isValidChannelId(value: unknown): value is string {
  return typeof value === 'string'
    && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value)
}
