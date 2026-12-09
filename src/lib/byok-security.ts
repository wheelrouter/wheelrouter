const localDevelopmentSecret = 'local-development-secret'
const maxProviderKeyLength = 4096
const minProviderKeyLength = 12
const visiblePrefixLength = 3

type ByokEnvironment = Record<string, string | undefined>

export type ByokKeyHint = {
  keyLast4: string
  keyPrefix: string
}

export function createByokKeyHint(providerKey: string): ByokKeyHint {
  return normalizeByokKeyHint({
    keyLast4: providerKey,
    keyPrefix: providerKey,
  })
}

export function normalizeByokKeyHint(input: ByokKeyHint): ByokKeyHint {
  return {
    keyLast4: input.keyLast4.slice(-4),
    keyPrefix: input.keyPrefix.slice(0, visiblePrefixLength),
  }
}

export function formatByokKeyLabel(input: ByokKeyHint) {
  const hint = normalizeByokKeyHint(input)
  return `${hint.keyPrefix}...${hint.keyLast4}`
}

export function readProviderKey(input: unknown) {
  if (typeof input !== 'string') {
    return null
  }

  const providerKey = input.trim()
  return providerKey.length >= minProviderKeyLength &&
    providerKey.length <= maxProviderKeyLength
    ? providerKey
    : null
}

export function readByokEncryptionSecret(
  environment: ByokEnvironment = process.env,
) {
  const dedicatedSecret = readNonBlankSecret(environment.BYOK_ENCRYPTION_KEY)

  if (dedicatedSecret) {
    return dedicatedSecret
  }

  const legacySecret = readNonBlankSecret(environment.BETTER_AUTH_SECRET)

  if (legacySecret) {
    return legacySecret
  }

  if (environment.NODE_ENV === 'production') {
    throw new Error(
      'BYOK_ENCRYPTION_KEY or BETTER_AUTH_SECRET is required to encrypt provider credentials in production.',
    )
  }

  return localDevelopmentSecret
}

function readNonBlankSecret(value: string | undefined) {
  return value && value.trim().length > 0 ? value : null
}
