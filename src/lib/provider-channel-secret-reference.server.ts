export type ProviderChannelSecretReferenceErrorCode =
  | 'invalid_reference'
  | 'invalid_value'
  | 'missing_value'
  | 'placeholder_value'
  | 'secret_store_unavailable'

export type ProviderChannelSecretReferenceResolution =
  | {
      configured: true
      source: 'env' | 'secret-store'
      /** Non-enumerable so generic logs, spreads, and JSON cannot expose it. */
      value: string
    }
  | {
      code: ProviderChannelSecretReferenceErrorCode
      configured: false
      source: 'env' | 'secret-store'
    }

export type ProviderChannelSecretEnvironment = Readonly<
  Record<string, string | undefined>
>

const MAX_CREDENTIAL_LENGTH = 16_384
const controlCharacter = /[\u0000-\u001f\u007f]/

/**
 * Resolves a channel credential reference without consulting process.env or a
 * network secret store. The caller must inject the exact environment map.
 */
export function resolveProviderChannelSecretReference(
  reference: unknown,
  environment: ProviderChannelSecretEnvironment,
): ProviderChannelSecretReferenceResolution {
  const parsed = parseProviderChannelSecretReference(reference)
  if (!parsed) {
    return unavailable(
      typeof reference === 'string' && reference.startsWith('secret/')
        ? 'secret-store'
        : 'env',
      'invalid_reference',
    )
  }

  if (parsed.source === 'env') {
    let rawValue: unknown
    try {
      rawValue = environment[parsed.envName]
    } catch {
      return unavailable('env', 'invalid_value')
    }
    if (typeof rawValue !== 'string') {
      return unavailable('env', 'missing_value')
    }
    // Match the secret-store credential bounds before trimming, so malformed
    // header material cannot become a dispatch-ready environment credential.
    if (rawValue.length > MAX_CREDENTIAL_LENGTH || controlCharacter.test(rawValue)) {
      return unavailable('env', 'invalid_value')
    }
    const value = rawValue.trim()
    if (value.length === 0) return unavailable('env', 'missing_value')
    if (isPlaceholder(value)) {
      return unavailable('env', 'placeholder_value')
    }
    return configuredEnvironmentValue(value)
  }

  if (parsed.source === 'secret-store') {
    // Reserved for a future injected secret-store adapter. Never treat the
    // reference path itself as credential material.
    return unavailable('secret-store', 'secret_store_unavailable')
  }

  return unavailable('env', 'invalid_reference')
}

function configuredEnvironmentValue(
  value: string,
): ProviderChannelSecretReferenceResolution {
  const resolution = {
    configured: true as const,
    source: 'env' as const,
  } as ProviderChannelSecretReferenceResolution

  Object.defineProperty(resolution, 'value', {
    configurable: false,
    enumerable: false,
    value,
    writable: false,
  })
  return resolution
}

function unavailable(
  source: 'env' | 'secret-store',
  code: ProviderChannelSecretReferenceErrorCode,
): ProviderChannelSecretReferenceResolution {
  return { code, configured: false, source }
}

function isPlaceholder(value: string): boolean {
  const normalized = value.toLowerCase()
  return normalized === 'xxx' || normalized.includes('replace-me')
}

import { parseProviderChannelSecretReference } from '#/lib/provider-channel-secret-reference-parser'
