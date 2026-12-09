export type GenerationContentJsonValue =
  | null
  | boolean
  | number
  | string
  | Array<GenerationContentJsonValue>
  | { [key: string]: GenerationContentJsonValue }

export const GENERATION_CONTENT_STORAGE_LIMITS = Object.freeze({
  maxArrayLength: 1_000,
  maxDepth: 32,
  maxJsonLength: 1_000_000,
  maxNodes: 10_000,
  maxObjectProperties: 1_000,
  maxStringLength: 100_000,
})

type PendingValue = Readonly<{
  depth: number
  value: unknown
}>

/**
 * Parses untrusted generation content read from storage. Invalid or excessive
 * values fail closed to the caller-provided fallback.
 */
export function parseStoredGenerationContent(
  storedJson: unknown,
  fallback: GenerationContentJsonValue,
): GenerationContentJsonValue {
  try {
    if (
      typeof storedJson !== 'string' ||
      storedJson.length > GENERATION_CONTENT_STORAGE_LIMITS.maxJsonLength
    ) {
      return fallback
    }

    const parsed: unknown = JSON.parse(storedJson)
    return isBoundedGenerationContentJson(parsed) ? parsed : fallback
  } catch {
    return fallback
  }
}

function isBoundedGenerationContentJson(
  value: unknown,
): value is GenerationContentJsonValue {
  const pending: Array<PendingValue> = [{ depth: 0, value }]
  let nodes = 0

  while (pending.length > 0) {
    const current = pending.pop()
    if (!current) return false

    nodes += 1
    if (
      nodes > GENERATION_CONTENT_STORAGE_LIMITS.maxNodes ||
      current.depth > GENERATION_CONTENT_STORAGE_LIMITS.maxDepth
    ) {
      return false
    }

    const currentValue = current.value
    if (currentValue === null || typeof currentValue === 'boolean') continue

    if (typeof currentValue === 'number') {
      if (!Number.isFinite(currentValue)) return false
      continue
    }

    if (typeof currentValue === 'string') {
      if (
        currentValue.length >
        GENERATION_CONTENT_STORAGE_LIMITS.maxStringLength
      ) {
        return false
      }
      continue
    }

    if (Array.isArray(currentValue)) {
      if (
        currentValue.length >
        GENERATION_CONTENT_STORAGE_LIMITS.maxArrayLength
      ) {
        return false
      }

      for (const child of currentValue) {
        pending.push({ depth: current.depth + 1, value: child })
      }
      continue
    }

    if (typeof currentValue !== 'object') return false

    const prototype = Object.getPrototypeOf(currentValue)
    if (prototype !== Object.prototype && prototype !== null) return false

    const entries = Object.entries(currentValue)
    if (
      entries.length >
      GENERATION_CONTENT_STORAGE_LIMITS.maxObjectProperties
    ) {
      return false
    }

    for (const [key, child] of entries) {
      if (key.length > GENERATION_CONTENT_STORAGE_LIMITS.maxStringLength) {
        return false
      }
      pending.push({ depth: current.depth + 1, value: child })
    }
  }

  return true
}
