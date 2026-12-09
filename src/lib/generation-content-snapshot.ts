import { types as nodeUtilTypes } from 'node:util'

export type GenerationContentJsonPrimitive = boolean | null | number | string
export type GenerationContentJsonValue =
  | GenerationContentJsonPrimitive
  | ReadonlyArray<GenerationContentJsonValue>
  | { readonly [key: string]: GenerationContentJsonValue }

export type GenerationContentSnapshotLimits = Readonly<{
  maxArrayLength: number
  maxDepth: number
  maxNodes: number
  maxObjectProperties: number
  maxSerializedBytes: number
  maxStringLength: number
}>

export type GenerationContentSnapshotLimit = keyof GenerationContentSnapshotLimits

export type GenerationContentSnapshotFailureCode =
  | 'accessor'
  | 'cycle'
  | 'invalid_limits'
  | 'limit_exceeded'
  | 'serialization_failed'
  | 'unsupported_object'
  | 'unsupported_type'

export type GenerationContentSnapshotFailure = Readonly<{
  code: GenerationContentSnapshotFailureCode
  limit?: GenerationContentSnapshotLimit
  path: ReadonlyArray<number | string>
}>

export type GenerationContentSnapshotResult =
  | Readonly<{
      ok: true
      serializedBytes: number
      value: GenerationContentJsonValue
    }>
  | Readonly<{
      error: GenerationContentSnapshotFailure
      ok: false
    }>

export const DEFAULT_GENERATION_CONTENT_SNAPSHOT_LIMITS: GenerationContentSnapshotLimits =
  Object.freeze({
    maxArrayLength: 1_000,
    maxDepth: 32,
    maxNodes: 10_000,
    maxObjectProperties: 1_000,
    maxSerializedBytes: 1_000_000,
    maxStringLength: 100_000,
  })

const LIMIT_CEILINGS: GenerationContentSnapshotLimits = Object.freeze({
  maxArrayLength: 100_000,
  maxDepth: 128,
  maxNodes: 100_000,
  maxObjectProperties: 100_000,
  maxSerializedBytes: 16 * 1024 * 1024,
  maxStringLength: 4 * 1024 * 1024,
})

const LIMIT_KEYS = Object.freeze(
  Object.keys(DEFAULT_GENERATION_CONTENT_SNAPSHOT_LIMITS).sort() as GenerationContentSnapshotLimit[],
)

type CloneSuccess = Readonly<{
  bytes: number
  value: GenerationContentJsonValue
}>

type CloneResult = CloneSuccess | GenerationContentSnapshotFailure

/**
 * Creates a detached, deeply frozen JSON value without reading properties
 * through ordinary property access. This boundary is intentionally stricter
 * than JSON.stringify: accessors, proxies, sparse arrays, and non-plain
 * objects fail closed instead of being coerced.
 */
export function createGenerationContentSnapshot(
  input: unknown,
  overrides?: Partial<GenerationContentSnapshotLimits>,
): GenerationContentSnapshotResult {
  const limits = resolveLimits(overrides)
  if (!limits) {
    return failureResult({ code: 'invalid_limits', path: [] })
  }

  const state = {
    ancestors: new WeakSet<object>(),
    limits,
    nodes: 0,
    path: [] as Array<number | string>,
  }
  const cloned = cloneValue(input, 0, state)
  if ('code' in cloned) return failureResult(cloned)

  try {
    const serialized = JSON.stringify(cloned.value)
    const serializedBytes = utf8Bytes(serialized)
    if (serializedBytes > limits.maxSerializedBytes) {
      return failureResult(limitFailure('maxSerializedBytes', []))
    }
    return Object.freeze({ ok: true, serializedBytes, value: cloned.value })
  } catch {
    return failureResult({ code: 'serialization_failed', path: [] })
  }
}

function cloneValue(
  input: unknown,
  depth: number,
  state: {
    ancestors: WeakSet<object>
    limits: GenerationContentSnapshotLimits
    nodes: number
    path: Array<number | string>
  },
): CloneResult {
  if (depth > state.limits.maxDepth) {
    return limitFailure('maxDepth', state.path)
  }
  state.nodes += 1
  if (state.nodes > state.limits.maxNodes) {
    return limitFailure('maxNodes', state.path)
  }

  if (input === null || typeof input === 'boolean') {
    return { bytes: input === null ? 4 : input ? 4 : 5, value: input }
  }
  if (typeof input === 'string') {
    if (input.length > state.limits.maxStringLength) {
      return limitFailure('maxStringLength', state.path)
    }
    const serialized = JSON.stringify(input)
    const bytes = utf8Bytes(serialized)
    if (bytes > state.limits.maxSerializedBytes) {
      return limitFailure('maxSerializedBytes', state.path)
    }
    return { bytes, value: input }
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) {
      return snapshotFailure('unsupported_type', state.path)
    }
    const value = Object.is(input, -0) ? 0 : input
    return { bytes: JSON.stringify(value).length, value }
  }
  if (typeof input !== 'object') {
    return snapshotFailure('unsupported_type', state.path)
  }
  if (nodeUtilTypes.isProxy(input)) {
    return snapshotFailure('unsupported_object', state.path)
  }
  if (state.ancestors.has(input)) {
    return snapshotFailure('cycle', state.path)
  }

  state.ancestors.add(input)
  try {
    return Array.isArray(input)
      ? cloneArray(input, depth, state)
      : cloneObject(input, depth, state)
  } catch {
    return snapshotFailure('unsupported_object', state.path)
  } finally {
    state.ancestors.delete(input)
  }
}

function cloneArray(
  input: unknown[],
  depth: number,
  state: Parameters<typeof cloneValue>[2],
): CloneResult {
  if (Object.getPrototypeOf(input) !== Array.prototype) {
    return snapshotFailure('unsupported_object', state.path)
  }

  const descriptors = readDataDescriptors(input, state.path)
  if ('code' in descriptors) return descriptors
  const lengthDescriptor = descriptors.get('length')
  const length = lengthDescriptor?.value
  if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) {
    return snapshotFailure('unsupported_object', state.path)
  }
  if (length > state.limits.maxArrayLength) {
    return limitFailure('maxArrayLength', state.path)
  }
  if (descriptors.size !== length + 1) {
    return snapshotFailure('unsupported_object', state.path)
  }

  const output: GenerationContentJsonValue[] = []
  let bytes = 2
  for (let index = 0; index < length; index += 1) {
    const descriptor = descriptors.get(String(index))
    if (!descriptor || !descriptor.enumerable) {
      return snapshotFailure('unsupported_object', [...state.path, index])
    }
    state.path.push(index)
    const child = cloneValue(descriptor.value, depth + 1, state)
    state.path.pop()
    if ('code' in child) return child
    bytes += child.bytes + (index === 0 ? 0 : 1)
    if (bytes > state.limits.maxSerializedBytes) {
      return limitFailure('maxSerializedBytes', state.path)
    }
    output.push(child.value)
  }
  return { bytes, value: Object.freeze(output) }
}

function cloneObject(
  input: object,
  depth: number,
  state: Parameters<typeof cloneValue>[2],
): CloneResult {
  const prototype = Object.getPrototypeOf(input)
  if (prototype !== Object.prototype && prototype !== null) {
    return snapshotFailure('unsupported_object', state.path)
  }

  const descriptors = readDataDescriptors(input, state.path)
  if ('code' in descriptors) return descriptors
  if (descriptors.size > state.limits.maxObjectProperties) {
    return limitFailure('maxObjectProperties', state.path)
  }

  const keys = [...descriptors.keys()].sort()
  const output = {} as Record<string, GenerationContentJsonValue>
  let bytes = 2
  for (const [index, key] of keys.entries()) {
    const descriptor = descriptors.get(key)
    if (!descriptor?.enumerable) {
      return snapshotFailure('unsupported_object', [...state.path, key])
    }
    if (key.length > state.limits.maxStringLength) {
      return limitFailure('maxStringLength', [...state.path, key])
    }

    state.path.push(key)
    const child = cloneValue(descriptor.value, depth + 1, state)
    state.path.pop()
    if ('code' in child) return child

    bytes += utf8Bytes(JSON.stringify(key)) + 1 + child.bytes + (index === 0 ? 0 : 1)
    if (bytes > state.limits.maxSerializedBytes) {
      return limitFailure('maxSerializedBytes', state.path)
    }
    Object.defineProperty(output, key, {
      configurable: false,
      enumerable: true,
      value: child.value,
      writable: false,
    })
  }
  return { bytes, value: Object.freeze(output) }
}

function readDataDescriptors(
  input: object,
  path: ReadonlyArray<number | string>,
): Map<string, PropertyDescriptor> | GenerationContentSnapshotFailure {
  const descriptors = new Map<string, PropertyDescriptor>()
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== 'string') {
      return snapshotFailure('unsupported_object', path)
    }
    const descriptor = Object.getOwnPropertyDescriptor(input, key)
    if (!descriptor) return snapshotFailure('unsupported_object', path)
    if (!('value' in descriptor)) {
      return snapshotFailure('accessor', [...path, key])
    }
    descriptors.set(key, descriptor)
  }
  return descriptors
}

function resolveLimits(
  overrides: Partial<GenerationContentSnapshotLimits> | undefined,
): GenerationContentSnapshotLimits | null {
  if (overrides === undefined) return DEFAULT_GENERATION_CONTENT_SNAPSHOT_LIMITS
  if (
    typeof overrides !== 'object'
    || overrides === null
    || nodeUtilTypes.isProxy(overrides)
    || (Object.getPrototypeOf(overrides) !== Object.prototype
      && Object.getPrototypeOf(overrides) !== null)
  ) {
    return null
  }

  try {
    const descriptors = readDataDescriptors(overrides, [])
    if ('code' in descriptors) return null
    if ([...descriptors.keys()].some((key) => !LIMIT_KEYS.includes(key as GenerationContentSnapshotLimit))) {
      return null
    }

    const resolved = { ...DEFAULT_GENERATION_CONTENT_SNAPSHOT_LIMITS }
    for (const key of LIMIT_KEYS) {
      const descriptor = descriptors.get(key)
      if (!descriptor) continue
      const value = descriptor.value
      const minimum = key === 'maxDepth' ? 0 : 1
      if (
        !descriptor.enumerable
        || typeof value !== 'number'
        || !Number.isSafeInteger(value)
        || value < minimum
        || value > LIMIT_CEILINGS[key]
      ) {
        return null
      }
      resolved[key] = value
    }
    return Object.freeze(resolved)
  } catch {
    return null
  }
}

function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).byteLength
}

function limitFailure(
  limit: GenerationContentSnapshotLimit,
  path: ReadonlyArray<number | string>,
): GenerationContentSnapshotFailure {
  return snapshotFailure('limit_exceeded', path, limit)
}

function snapshotFailure(
  code: GenerationContentSnapshotFailureCode,
  path: ReadonlyArray<number | string>,
  limit?: GenerationContentSnapshotLimit,
): GenerationContentSnapshotFailure {
  return Object.freeze({
    code,
    ...(limit === undefined ? {} : { limit }),
    path: Object.freeze([...path]),
  })
}

function failureResult(error: GenerationContentSnapshotFailure): GenerationContentSnapshotResult {
  return Object.freeze({ error, ok: false })
}
