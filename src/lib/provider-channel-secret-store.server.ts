import {
  resolveProviderChannelSecretReference,
  type ProviderChannelSecretEnvironment,
  type ProviderChannelSecretReferenceResolution,
} from '#/lib/provider-channel-secret-reference.server'
import { parseProviderChannelSecretReference } from '#/lib/provider-channel-secret-reference-parser'

const MAX_CREDENTIAL_LENGTH = 16_384
const DEFAULT_RESOLVER_TIMEOUT_MS = 5_000
const MAX_RESOLVER_TIMEOUT_MS = 30_000
const controlCharacter = /[\u0000-\u001f\u007f]/

export type ProviderChannelSecretStoreClock = Readonly<{
  clearTimeout: (handle: unknown) => void
  setTimeout: (callback: () => void, delayMs: number) => unknown
}>

const systemClock: ProviderChannelSecretStoreClock = {
  clearTimeout: (handle) => globalThis.clearTimeout(
    handle as ReturnType<typeof globalThis.setTimeout>,
  ),
  setTimeout: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
}

export type ProviderChannelSecretStoreReader = (input: Readonly<{
  path: string
  signal?: AbortSignal
}>) => string | null | undefined | Promise<string | null | undefined>

export type ResolveProviderChannelSecretStoreReferenceInput = Readonly<{
  clock?: ProviderChannelSecretStoreClock
  readSecret: ProviderChannelSecretStoreReader
  signal?: AbortSignal
  timeoutMs?: number
}>

export type ResolveProviderChannelSecretReferenceInput = Readonly<{
  clock?: ProviderChannelSecretStoreClock
  environment: ProviderChannelSecretEnvironment
  readSecret?: ProviderChannelSecretStoreReader
  signal?: AbortSignal
  timeoutMs?: number
}>

/** Resolves env: references locally and secret/ references only when a reader is injected. */
export async function resolveProviderChannelSecretReferenceWithStore(
  reference: unknown,
  input: ResolveProviderChannelSecretReferenceInput,
): Promise<ProviderChannelSecretReferenceResolution> {
  const local = resolveProviderChannelSecretReference(reference, input.environment)
  if (
    local.configured || local.source !== 'secret-store' ||
    local.code !== 'secret_store_unavailable'
  ) {
    return local
  }
  if (!input.readSecret) return local
  return resolveProviderChannelSecretStoreReference(reference, {
    clock: input.clock,
    readSecret: input.readSecret,
    signal: input.signal,
    timeoutMs: input.timeoutMs,
  })
}

/**
 * Resolves an already configured secret-store reference through an injected
 * adapter. This boundary deliberately owns neither ambient configuration nor
 * a default secret-store implementation.
 */
export async function resolveProviderChannelSecretStoreReference(
  reference: unknown,
  input: ResolveProviderChannelSecretStoreReferenceInput,
): Promise<ProviderChannelSecretReferenceResolution> {
  const path = readSecretStorePath(reference)
  if (!path) return unavailable('invalid_reference')
  if (input.signal?.aborted) return unavailable('secret_store_unavailable')

  const controller = new AbortController()
  const abort = () => controller.abort()
  input.signal?.addEventListener('abort', abort, { once: true })
  if (input.signal?.aborted) controller.abort()

  const clock = input.clock ?? systemClock
  let timeoutHandle: unknown
  try {
    timeoutHandle = clock.setTimeout(abort, resolverTimeoutMs(input.timeoutMs))
  } catch {
    input.signal?.removeEventListener('abort', abort)
    return unavailable('secret_store_unavailable')
  }

  if (controller.signal.aborted) {
    clearResolverTimeout(clock, timeoutHandle)
    input.signal?.removeEventListener('abort', abort)
    return unavailable('secret_store_unavailable')
  }

  let removeCancellationListener = () => {}
  const cancellation = new Promise<{ status: 'cancelled' }>((resolve) => {
    const onAbort = () => resolve({ status: 'cancelled' })
    removeCancellationListener = () => controller.signal.removeEventListener(
      'abort',
      onAbort,
    )
    controller.signal.addEventListener('abort', onAbort, { once: true })
  })
  let pendingRead: ReturnType<ProviderChannelSecretStoreReader>
  try {
    pendingRead = input.readSecret(secretRequest(path, controller.signal))
  } catch {
    clearResolverTimeout(clock, timeoutHandle)
    removeCancellationListener()
    input.signal?.removeEventListener('abort', abort)
    return unavailable('secret_store_unavailable')
  }
  const read = Promise.resolve(pendingRead).then(
    (value) => ({ status: 'resolved' as const, value }),
    () => ({ status: 'failed' as const }),
  )
  const outcome = await Promise.race([read, cancellation])

  clearResolverTimeout(clock, timeoutHandle)
  removeCancellationListener()
  input.signal?.removeEventListener('abort', abort)

  // A read can win the promise race just before cancellation is delivered.
  // Recheck the signal before exposing credential material to the caller.
  if (controller.signal.aborted || outcome.status !== 'resolved') {
    return unavailable('secret_store_unavailable')
  }
  const rawValue = outcome.value

  if (typeof rawValue !== 'string' || rawValue.trim().length === 0) {
    return unavailable('missing_value')
  }
  if (
    rawValue.length > MAX_CREDENTIAL_LENGTH ||
    controlCharacter.test(rawValue)
  ) {
    return unavailable('secret_store_unavailable')
  }

  const value = rawValue.trim()
  if (isPlaceholder(value)) return unavailable('placeholder_value')
  return configuredValue(value)
}

function resolverTimeoutMs(timeoutMs: number | undefined): number {
  if (typeof timeoutMs !== 'number' || !Number.isFinite(timeoutMs)) {
    return DEFAULT_RESOLVER_TIMEOUT_MS
  }
  return Math.min(MAX_RESOLVER_TIMEOUT_MS, Math.max(1, Math.floor(timeoutMs)))
}

function clearResolverTimeout(
  clock: ProviderChannelSecretStoreClock,
  handle: unknown,
): void {
  try {
    clock.clearTimeout(handle)
  } catch {
    // Clock adapters are untrusted; cleanup failures must remain secret-safe.
  }
}

function secretRequest(path: string, signal?: AbortSignal) {
  const request = signal ? { signal } as { path: string; signal?: AbortSignal } :
    {} as { path: string; signal?: AbortSignal }
  Object.defineProperty(request, 'path', {
    configurable: false,
    enumerable: false,
    value: path,
    writable: false,
  })
  return Object.freeze(request)
}

function readSecretStorePath(reference: unknown): string | null {
  const parsed = parseProviderChannelSecretReference(reference)
  return parsed?.source === 'secret-store' ? parsed.storePath : null
}

function configuredValue(
  value: string,
): ProviderChannelSecretReferenceResolution {
  const resolution = {
    configured: true as const,
    source: 'secret-store' as const,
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
  code: 'invalid_reference' | 'missing_value' | 'placeholder_value' | 'secret_store_unavailable',
): ProviderChannelSecretReferenceResolution {
  return Object.freeze({ code, configured: false, source: 'secret-store' })
}

function isPlaceholder(value: string): boolean {
  const normalized = value.toLowerCase()
  return normalized === 'xxx' || normalized.includes('replace-me')
}
