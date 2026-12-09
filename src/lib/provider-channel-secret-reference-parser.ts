export const PROVIDER_CHANNEL_SECRET_REFERENCE_MAX_LENGTH = 159

const envReference = /^env:([A-Z][A-Z0-9_]{0,127})$/
const secretStoreSegment = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

export type ProviderChannelSecretReference =
  | Readonly<{
      envName: string
      source: 'env'
    }>
  | Readonly<{
      source: 'secret-store'
      storePath: string
    }>

/**
 * Parses the supported credential-reference grammar without resolving or
 * retaining credential material. Invalid and raw-secret inputs return null.
 */
export function parseProviderChannelSecretReference(
  input: unknown,
): ProviderChannelSecretReference | null {
  if (
    typeof input !== 'string' ||
    input.length === 0 ||
    input.length > PROVIDER_CHANNEL_SECRET_REFERENCE_MAX_LENGTH
  ) {
    return null
  }

  const envMatch = envReference.exec(input)
  if (envMatch) {
    return Object.freeze({ envName: envMatch[1], source: 'env' as const })
  }

  if (!input.startsWith('secret/')) return null

  const storePath = input.slice('secret/'.length)
  const segments = storePath.split('/')
  if (
    segments.length === 0 ||
    !segments.every(
      segment =>
        segment !== '.' &&
        segment !== '..' &&
        secretStoreSegment.test(segment),
    )
  ) {
    return null
  }

  return Object.freeze({ source: 'secret-store' as const, storePath })
}
