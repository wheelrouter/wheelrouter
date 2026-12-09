import { and, inArray } from 'drizzle-orm'

import { db } from '#/db'
import { providerChannel } from '#/db/schema'
import { parseProviderChannelSecretReference } from '#/lib/provider-channel-secret-reference-parser'

export const PROVIDER_CHANNEL_KEY_REFERENCE_ID_LIMIT = 64

export type ProviderChannelKeyReferenceMap = Readonly<Record<string, string>>

const channelId = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/

/**
 * Loads only credential references needed by an already-selected execution
 * plan. It neither resolves references nor consults ambient process state.
 */
export async function loadProviderChannelKeyReferences(
  input: unknown,
): Promise<ProviderChannelKeyReferenceMap> {
  const ids = readChannelIds(input)
  if (!ids) return emptyReferenceMap()

  try {
    const rows = await db
      .select({
        id: providerChannel.id,
        keyReference: providerChannel.keyReference,
      })
      .from(providerChannel)
      .where(and(
        inArray(providerChannel.id, ids),
        inArray(providerChannel.status, ['enabled', 'degraded']),
      ))

    const references = Object.create(null) as Record<string, string>
    const requestedIds = new Set(ids)
    for (const row of rows) {
      if (!requestedIds.has(row.id) || !isValidReference(row.keyReference)) continue
      Object.defineProperty(references, row.id, {
        configurable: false,
        enumerable: false,
        value: row.keyReference,
        writable: false,
      })
    }
    return Object.freeze(references)
  } catch {
    // Keep this warning fixed: database errors can contain credentials or hosts.
    console.warn('Provider channel key-reference lookup failed; skipping private configuration.')
    return emptyReferenceMap()
  }
}

function readChannelIds(input: unknown): string[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > PROVIDER_CHANNEL_KEY_REFERENCE_ID_LIMIT) {
    return null
  }
  if (!input.every(value => typeof value === 'string' && channelId.test(value))) {
    return null
  }
  return [...new Set(input)]
}

function isValidReference(value: unknown): value is string {
  return typeof value === 'string' &&
    parseProviderChannelSecretReference(value) !== null
}

function emptyReferenceMap(): ProviderChannelKeyReferenceMap {
  return Object.freeze(Object.create(null) as Record<string, string>)
}
