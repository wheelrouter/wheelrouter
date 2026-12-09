import type { ProviderChannelKeyReferenceMap } from '#/lib/provider-channel-key-reference-loader.server'
import type { ProviderChannelSecretEnvironment } from '#/lib/provider-channel-secret-reference.server'
import { parseProviderChannelSecretReference } from '#/lib/provider-channel-secret-reference-parser'

export const PROVIDER_CHANNEL_SECRET_ENVIRONMENT_LIMIT = 64

export type ProviderChannelSecretEnvironmentSource = Readonly<
  Record<string, string | undefined>
>

const channelId = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/

/**
 * Copies only explicitly referenced environment values into a private,
 * request-scoped map. Reference and result values remain non-enumerable so
 * generic logging and serialization cannot expose credential material.
 */
export function loadProviderChannelSecretEnvironment(
  references: ProviderChannelKeyReferenceMap,
  source: ProviderChannelSecretEnvironmentSource = process.env,
): ProviderChannelSecretEnvironment {
  const requestedNames = readRequestedNames(references)
  if (!requestedNames) return emptyEnvironment()

  const environment = Object.create(null) as Record<string, string | undefined>
  for (const name of requestedNames) {
    let value: string | undefined
    try {
      value = source[name]
    } catch {
      // Environment adapters may throw errors containing secret material.
      continue
    }
    if (typeof value !== 'string') continue

    Object.defineProperty(environment, name, {
      configurable: false,
      enumerable: false,
      value,
      writable: false,
    })
  }
  return Object.freeze(environment)
}

function readRequestedNames(
  references: ProviderChannelKeyReferenceMap,
): readonly string[] | null {
  let ids: string[]
  try {
    ids = Object.getOwnPropertyNames(references)
  } catch {
    return null
  }
  if (ids.length > PROVIDER_CHANNEL_SECRET_ENVIRONMENT_LIMIT) return null

  const names = new Set<string>()
  for (const id of ids) {
    if (!channelId.test(id)) continue

    let descriptor: PropertyDescriptor | undefined
    try {
      descriptor = Object.getOwnPropertyDescriptor(references, id)
    } catch {
      return null
    }
    if (!descriptor || descriptor.enumerable || !('value' in descriptor)) continue

    const parsed = parseProviderChannelSecretReference(descriptor.value)
    if (parsed?.source === 'env') names.add(parsed.envName)
  }
  return Object.freeze([...names])
}

function emptyEnvironment(): ProviderChannelSecretEnvironment {
  return Object.freeze(Object.create(null) as Record<string, string | undefined>)
}
