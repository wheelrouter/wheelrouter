import { parseProviderChannelSecretBindingMap } from '#/lib/provider-channel-cloudflare-secret-store-config'
import type { ProviderChannelSecretStoreReader } from '#/lib/provider-channel-secret-store.server'

const CONFIG_BINDING = 'PROVIDER_CHANNEL_SECRET_BINDINGS'

type Environment = object

/**
 * Builds a fail-closed adapter for explicitly configured Cloudflare Secrets
 * Store bindings. Neither configuration nor lookups enumerate the environment.
 */
export function createCloudflareProviderChannelSecretStoreReader(
  environment: unknown,
): ProviderChannelSecretStoreReader | undefined {
  if (!isObject(environment)) return undefined

  const rawConfig = ownDataValue(environment, CONFIG_BINDING)
  const bindings = parseProviderChannelSecretBindingMap(rawConfig)
  if (!bindings) return undefined

  return async (input) => {
    try {
      const path = ownDataValue(input, 'path')
      const signalValue = ownDataValue(input, 'signal')
      if (typeof path !== 'string') return undefined

      const signal = readAbortSignal(signalValue)
      if (signalValue !== undefined && !signal) return undefined
      if (signal?.aborted) return undefined

      const configuredBinding = bindings.get(path)
      if (!configuredBinding) return undefined

      const binding = ownDataValue(environment, configuredBinding)
      if (!isObject(binding)) return undefined

      const get = dataValueInPrototypeChain(binding, 'get')
      if (typeof get !== 'function') return undefined

      // Environment and binding descriptor lookups are untrusted and may run
      // proxy traps. Recheck cancellation after those lookups so a trap cannot
      // abort the request and still cause secret material to be loaded.
      if (signal?.aborted) return undefined

      const pending = Reflect.apply(get, binding, [])
      const value = await settleSecretRead(pending, signal)
      // Winning the read race does not guarantee the caller is still active.
      return signal?.aborted ? undefined : value
    } catch {
      return undefined
    }
  }
}

function ownDataValue(target: object, property: string): unknown {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(target, property)
    return descriptor && 'value' in descriptor ? descriptor.value : undefined
  } catch {
    return undefined
  }
}

function dataValueInPrototypeChain(target: object, property: string): unknown {
  let current: object | null = target
  for (let depth = 0; current && depth < 8; depth += 1) {
    const value = ownDataValue(current, property)
    if (value !== undefined) return value
    try {
      current = Object.getPrototypeOf(current) as object | null
    } catch {
      return undefined
    }
  }
  return undefined
}

function isObject(value: unknown): value is Environment {
  return (typeof value === 'object' && value !== null) || typeof value === 'function'
}

function readAbortSignal(value: unknown): AbortSignal | undefined {
  if (value === undefined) return undefined
  try {
    return value instanceof AbortSignal ? value : undefined
  } catch {
    return undefined
  }
}

async function settleSecretRead(
  pending: unknown,
  signal: AbortSignal | undefined,
): Promise<string | null | undefined> {
  const read = Promise.resolve(pending).then(
    value => typeof value === 'string' || value === null ? value : undefined,
    () => undefined,
  )
  if (!signal) return await read
  if (signal.aborted) return undefined

  let removeAbortListener = () => {}
  const aborted = new Promise<undefined>((resolve) => {
    const onAbort = () => resolve(undefined)
    removeAbortListener = () => signal.removeEventListener('abort', onAbort)
    signal.addEventListener('abort', onAbort, { once: true })
  })

  try {
    return await Promise.race([read, aborted])
  } finally {
    removeAbortListener()
  }
}
