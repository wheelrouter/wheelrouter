import {
  executeProviderChannelDispatchPlan,
  ProviderChannelDispatchControlError,
  type ExecuteProviderChannelDispatchPlanInput,
  type ProviderChannelFallbackAuthorization,
  type ProviderChannelDispatchHealthResult,
  type ProviderChannelDispatchInput,
} from '#/lib/provider-channel-dispatch-executor.server'
import {
  buildProviderChannelExecutionPlan,
  type ProviderChannelExecutionPlanInput,
} from '#/lib/provider-channel-execution-plan.server'
import {
  loadProviderChannelKeyReferences,
  type ProviderChannelKeyReferenceMap,
} from '#/lib/provider-channel-key-reference-loader.server'
import { recordProviderChannelDispatchHealth } from '#/lib/provider-channel-health-recorder.server'
import {
  selectRuntimeProviderChannels,
  type RuntimeProviderChannelSelectionInput,
} from '#/lib/provider-channel-routing.server'
import { loadProviderChannelSecretEnvironment } from '#/lib/provider-channel-secret-environment.server'
import type { ProviderChannelSecretEnvironment } from '#/lib/provider-channel-secret-reference.server'
import { getProviderChannelSecretStoreReader } from '#/lib/provider-channel-secret-store-context.server'
import type { ProviderChannelSecretStoreReader } from '#/lib/provider-channel-secret-store.server'

export type ProviderChannelRequestInput = RuntimeProviderChannelSelectionInput & Readonly<{
  beforeFallback?(
    authorization: ProviderChannelFallbackAuthorization,
    response: Response,
  ): Promise<boolean>
  body: Readonly<Record<string, unknown>>
  environment?: ProviderChannelSecretEnvironment
  maxAttempts?: number
  signal?: AbortSignal
}>

export type ProviderChannelRequestComposerDependencies = Readonly<{
  buildExecutionPlan(
    input: ProviderChannelExecutionPlanInput,
  ): ReturnType<typeof buildProviderChannelExecutionPlan>
  dispatchAttempt(input: ProviderChannelDispatchInput): Promise<Response>
  executeDispatchPlan(
    input: ExecuteProviderChannelDispatchPlanInput,
  ): ReturnType<typeof executeProviderChannelDispatchPlan>
  loadEnvironment(
    references: ProviderChannelKeyReferenceMap,
  ): ProviderChannelSecretEnvironment
  loadKeyReferences(input: unknown): Promise<ProviderChannelKeyReferenceMap>
  recordHealth(result: ProviderChannelDispatchHealthResult): Promise<void>
  readSecret: ProviderChannelSecretStoreReader
  selectChannels: typeof selectRuntimeProviderChannels
}>

export type ProviderChannelRequestComposer = (
  input: ProviderChannelRequestInput,
) => Promise<Response | null>

/**
 * Joins request-level channel selection, private reference loading, plan
 * construction, and dispatch behind explicit dependency boundaries. The
 * default dispatch dependency never performs provider or network I/O.
 */
export function createProviderChannelRequestComposer(
  dependencies: Partial<ProviderChannelRequestComposerDependencies> = {},
): ProviderChannelRequestComposer {
  const selectChannels = dependencies.selectChannels ?? selectRuntimeProviderChannels
  const loadKeyReferences = dependencies.loadKeyReferences ?? loadProviderChannelKeyReferences
  const buildExecutionPlan = dependencies.buildExecutionPlan ?? buildProviderChannelExecutionPlan
  const executeDispatchPlan = dependencies.executeDispatchPlan ?? executeProviderChannelDispatchPlan
  const dispatchAttempt = dependencies.dispatchAttempt ?? disabledDispatchAttempt
  const loadEnvironment = dependencies.loadEnvironment ?? loadProviderChannelSecretEnvironment
  const recordHealth = dependencies.recordHealth ?? recordProviderChannelDispatchHealth
  const explicitReadSecret = dependencies.readSecret

  return async function composeProviderChannelRequest(input) {
    const selectionInput = toSelectionInput(input)

    let plan: Awaited<ReturnType<typeof buildProviderChannelExecutionPlan>>
    let selectedCount = 0
    try {
      const readSecret = explicitReadSecret ?? getProviderChannelSecretStoreReader()
      const selected = await selectChannels(selectionInput)
      selectedCount = selected.length
      const keyReferencesByChannelId = await loadKeyReferences(
        selected.map(channel => channel.id),
      )
      const environment = input.environment ?? loadEnvironment(keyReferencesByChannelId)
      plan = await buildExecutionPlan({
        ...selectionInput,
        environment,
        keyReferencesByChannelId,
        ...(readSecret ? { secretStoreReader: readSecret } : {}),
        ...(input.signal ? { signal: input.signal } : {}),
      })
    } catch {
      return configurationUnavailableResponse()
    }

    if (selectedCount > 0 && plan.attempts.length === 0) {
      return configurationUnavailableResponse()
    }

    try {
      return await executeDispatchPlan({
        ...(input.beforeFallback ? { beforeFallback: input.beforeFallback } : {}),
        body: input.body,
        dispatchAttempt,
        maxAttempts: input.maxAttempts,
        model: input.model,
        plan,
        recordHealth,
        signal: input.signal,
      })
    } catch (error) {
      if (error instanceof ProviderChannelDispatchControlError) throw error
      return dispatchFailedResponse()
    }
  }
}

function toSelectionInput(
  input: ProviderChannelRequestInput,
): RuntimeProviderChannelSelectionInput {
  return {
    allowedProviders: input.allowedProviders,
    model: input.model,
    now: input.now,
    providerOrder: input.providerOrder,
    requestSeed: input.requestSeed,
    required: input.required,
    routingGroup: input.routingGroup,
  }
}

async function disabledDispatchAttempt(): Promise<Response> {
  throw new Error('provider_channel_dispatch_not_configured')
}

function configurationUnavailableResponse() {
  return Response.json(
    {
      error: {
        code: 'provider_channel_configuration_unavailable',
        message: 'Provider channel configuration is unavailable.',
        param: null,
        type: 'api_error',
      },
    },
    { status: 503 },
  )
}

function dispatchFailedResponse() {
  return Response.json(
    {
      error: {
        code: 'provider_channel_dispatch_failed',
        message: 'The upstream provider request failed.',
        param: null,
        type: 'api_error',
      },
    },
    { status: 502 },
  )
}
