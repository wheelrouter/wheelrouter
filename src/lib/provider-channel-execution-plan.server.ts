import type { ProviderId } from '#/lib/ai/models'
import {
  selectRuntimeProviderChannels,
  type RuntimeProviderChannelSelectionInput,
} from '#/lib/provider-channel-routing.server'
import {
  resolveProviderChannelSecretReference,
  type ProviderChannelSecretEnvironment,
  type ProviderChannelSecretReferenceErrorCode,
} from '#/lib/provider-channel-secret-reference.server'
import {
  resolveProviderChannelSecretReferenceWithStore,
  type ProviderChannelSecretStoreReader,
} from '#/lib/provider-channel-secret-store.server'

export type ProviderChannelExecutionPlanInput = RuntimeProviderChannelSelectionInput & {
  environment: ProviderChannelSecretEnvironment
  /** Supplied by the server composition root; never include this map in logs. */
  keyReferencesByChannelId: Readonly<Record<string, unknown>>
  secretStoreReader?: ProviderChannelSecretStoreReader
  signal?: AbortSignal
}

export type ProviderChannelExecutionAttempt = Readonly<{
  apiKey: string
  baseUrl: string
  channelId: string
  provider: ProviderId
}>

export type ProviderChannelExecutionDiagnostic = Readonly<{
  channelId: string
  code: 'ready' | 'invalid_base_url' | ProviderChannelSecretReferenceErrorCode
  provider: ProviderId
  status: 'ready' | 'skipped'
}>

export type ProviderChannelExecutionPlan = Readonly<{
  /** Non-enumerable because every child contains dispatch-only secrets. */
  attempts: readonly ProviderChannelExecutionAttempt[]
  diagnostics: readonly ProviderChannelExecutionDiagnostic[]
}>

/**
 * Builds an ordered, dispatch-ready plan without performing provider I/O.
 * The composition root must inject both credential references and environment;
 * this module never reads ambient process state or a network secret store.
 */
export async function buildProviderChannelExecutionPlan(
  input: ProviderChannelExecutionPlanInput,
): Promise<ProviderChannelExecutionPlan> {
  const selected = await selectRuntimeProviderChannels(input)
  const attempts: ProviderChannelExecutionAttempt[] = []
  const diagnostics: ProviderChannelExecutionDiagnostic[] = []

  for (const channel of selected) {
    const provider = channel.provider as ProviderId
    const baseUrl = readSafeBaseUrl(channel.baseUrl)
    if (!baseUrl) {
      diagnostics.push(diagnostic(channel.id, provider, 'invalid_base_url'))
      continue
    }

    const reference = input.keyReferencesByChannelId[channel.id]
    const resolution = input.secretStoreReader
      ? await resolveProviderChannelSecretReferenceWithStore(reference, {
          environment: input.environment,
          readSecret: input.secretStoreReader,
          signal: input.signal,
        })
      : resolveProviderChannelSecretReference(reference, input.environment)
    if (!resolution.configured) {
      diagnostics.push(diagnostic(channel.id, provider, resolution.code))
      continue
    }

    attempts.push(sensitiveAttempt({
      apiKey: resolution.value,
      baseUrl,
      channelId: channel.id,
      provider,
    }))
    diagnostics.push(diagnostic(channel.id, provider, 'ready'))
  }

  return executionPlan(attempts, diagnostics)
}

function sensitiveAttempt(
  fields: ProviderChannelExecutionAttempt,
): ProviderChannelExecutionAttempt {
  const attempt = {} as ProviderChannelExecutionAttempt
  for (const [key, value] of Object.entries(fields)) {
    Object.defineProperty(attempt, key, {
      configurable: false,
      enumerable: false,
      value,
      writable: false,
    })
  }
  return Object.freeze(attempt)
}

function executionPlan(
  attempts: readonly ProviderChannelExecutionAttempt[],
  diagnostics: readonly ProviderChannelExecutionDiagnostic[],
): ProviderChannelExecutionPlan {
  const plan = {
    diagnostics: Object.freeze([...diagnostics]),
  } as ProviderChannelExecutionPlan
  Object.defineProperty(plan, 'attempts', {
    configurable: false,
    enumerable: false,
    value: Object.freeze([...attempts]),
    writable: false,
  })
  return Object.freeze(plan)
}

function diagnostic(
  channelId: string,
  provider: ProviderId,
  code: ProviderChannelExecutionDiagnostic['code'],
): ProviderChannelExecutionDiagnostic {
  return Object.freeze({
    channelId,
    code,
    provider,
    status: code === 'ready' ? 'ready' : 'skipped',
  })
}

function readSafeBaseUrl(input: unknown): string | null {
  if (typeof input !== 'string' || input.length === 0 || input.length > 2_048) {
    return null
  }
  try {
    const url = new URL(input)
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash
      ? url.toString()
      : null
  } catch {
    return null
  }
}
