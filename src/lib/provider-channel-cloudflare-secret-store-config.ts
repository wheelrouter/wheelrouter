import { parseProviderChannelSecretReference } from '#/lib/provider-channel-secret-reference-parser'

const MAX_BINDINGS = 64
const MAX_CONFIG_LENGTH = 32_768
const bindingName = /^[A-Z][A-Z0-9_]{0,127}$/

class ImmutableBindingMap implements ReadonlyMap<string, string> {
  readonly #entries: ReadonlyArray<readonly [string, string]>
  readonly #lookup: Map<string, string>

  constructor(entries: Iterable<readonly [string, string]>) {
    this.#entries = Object.freeze(
      Array.from(entries, ([path, binding]) => Object.freeze([path, binding] as const)),
    )
    this.#lookup = new Map(this.#entries)
    Object.freeze(this)
  }

  get size(): number {
    return this.#entries.length
  }

  get(key: string): string | undefined {
    return this.#lookup.get(key)
  }

  has(key: string): boolean {
    return this.#lookup.has(key)
  }

  entries(): MapIterator<[string, string]> {
    return new Map(this.#entries).entries()
  }

  keys(): MapIterator<string> {
    return new Map(this.#entries).keys()
  }

  values(): MapIterator<string> {
    return new Map(this.#entries).values()
  }

  forEach(
    callbackfn: (value: string, key: string, map: ReadonlyMap<string, string>) => void,
    thisArg?: unknown,
  ): void {
    for (const [key, value] of this.#entries) {
      callbackfn.call(thisArg, value, key, this)
    }
  }

  [Symbol.iterator](): MapIterator<[string, string]> {
    return this.entries()
  }
}

/**
 * Parses the explicit secret-path-to-binding map without inspecting a runtime
 * environment or resolving any secret material.
 */
export function parseProviderChannelSecretBindingMap(
  input: unknown,
): ReadonlyMap<string, string> | null {
  if (
    typeof input !== 'string' ||
    input.length === 0 ||
    input.length > MAX_CONFIG_LENGTH
  ) {
    return null
  }

  const cursor = { index: 0 }
  const result = new Map<string, string>()
  const configuredBindings = new Set<string>()

  skipWhitespace(input, cursor)
  if (input[cursor.index++] !== '{') return null
  skipWhitespace(input, cursor)
  if (input[cursor.index] === '}') return null

  while (cursor.index < input.length) {
    const path = readJsonString(input, cursor)
    if (path === null || result.has(path) || !isValidStorePath(path)) return null

    skipWhitespace(input, cursor)
    if (input[cursor.index++] !== ':') return null
    skipWhitespace(input, cursor)

    const configuredBinding = readJsonString(input, cursor)
    if (
      configuredBinding === null ||
      !bindingName.test(configuredBinding) ||
      configuredBindings.has(configuredBinding)
    ) return null

    result.set(path, configuredBinding)
    configuredBindings.add(configuredBinding)
    if (result.size > MAX_BINDINGS) return null

    skipWhitespace(input, cursor)
    const separator = input[cursor.index++]
    if (separator === '}') {
      skipWhitespace(input, cursor)
      return cursor.index === input.length
        ? new ImmutableBindingMap(result)
        : null
    }
    if (separator !== ',') return null
    skipWhitespace(input, cursor)
  }

  return null
}

function readJsonString(
  input: string,
  cursor: { index: number },
): string | null {
  if (input[cursor.index] !== '"') return null
  const start = cursor.index
  cursor.index += 1

  while (cursor.index < input.length) {
    const character = input[cursor.index]
    if (character === '"') {
      cursor.index += 1
      try {
        const value: unknown = JSON.parse(input.slice(start, cursor.index))
        return typeof value === 'string' ? value : null
      } catch {
        return null
      }
    }
    if (character === '\\') cursor.index += 1
    cursor.index += 1
  }

  return null
}

function skipWhitespace(input: string, cursor: { index: number }): void {
  while (
    input[cursor.index] === ' ' ||
    input[cursor.index] === '\t' ||
    input[cursor.index] === '\n' ||
    input[cursor.index] === '\r'
  ) {
    cursor.index += 1
  }
}

function isValidStorePath(path: string): boolean {
  if (path.startsWith('secret/')) return false
  const parsed = parseProviderChannelSecretReference(`secret/${path}`)
  return parsed?.source === 'secret-store' && parsed.storePath === path
}
