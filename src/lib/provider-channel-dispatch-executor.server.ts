import type { ProviderId } from '#/lib/ai/models'
import type {
  ProviderChannelExecutionAttempt,
  ProviderChannelExecutionPlan,
} from '#/lib/provider-channel-execution-plan.server'

export type ProviderChannelDispatchHealthResult = Readonly<{
  channelId: string
  code: 'dispatch_failed' | 'dispatch_succeeded'
  healthy: boolean
}>

export type ProviderChannelDispatchInput = Readonly<{
  apiKey: string
  baseUrl: string
  body: Readonly<Record<string, unknown>>
  channelId: string
  model: string
  provider: ProviderId
  signal?: AbortSignal
}>

export type ProviderChannelFallbackAuthorization = Readonly<{
  attemptIndex: number
  channelId: string
  provider: ProviderId
  status: number
}>

export type ExecuteProviderChannelDispatchPlanInput = Readonly<{
  body: Readonly<Record<string, unknown>>
  dispatchAttempt(input: ProviderChannelDispatchInput): Promise<Response>
  /**
   * Bounds provider dispatches for callers whose billing contract permits only
   * one accountable upstream attempt. Omit to preserve channel fallback.
   */
  maxAttempts?: number
  model: string
  plan: ProviderChannelExecutionPlan
  beforeFallback?(
    authorization: ProviderChannelFallbackAuthorization,
    response: Response,
  ): Promise<boolean>
  recordHealth(result: ProviderChannelDispatchHealthResult): Promise<void>
  signal?: AbortSignal
}>

/** Internal control-flow wrapper for trusted pre-dispatch policy failures. */
export class ProviderChannelDispatchControlError extends Error {
  constructor(readonly originalError: unknown) {
    super('Provider channel dispatch was stopped before network I/O.')
    this.name = 'ProviderChannelDispatchControlError'
  }
}

/**
 * Executes an already validated channel plan without owning provider or
 * persistence I/O. A null result deliberately hands control back to the
 * caller's existing route when no dispatch-ready channel is configured.
 */
export async function executeProviderChannelDispatchPlan(
  input: ExecuteProviderChannelDispatchPlanInput,
): Promise<Response | null> {
  const attempts = readAttempts(input.plan).slice(0, readMaxAttempts(input.maxAttempts))
  if (attempts.length === 0) return null
  if (input.signal?.aborted) return cancelledResponse()

  let lastResponse: Response | null = null
  for (const [attemptIndex, attempt] of attempts.entries()) {
    if (input.signal?.aborted) return cancelledResponse()

    let response: Response
    try {
      // Attempt fields are intentionally non-enumerable. Read each dispatch
      // value explicitly so spreading/serialization never becomes a secret
      // transport mechanism.
      response = await input.dispatchAttempt({
        apiKey: attempt.apiKey,
        baseUrl: attempt.baseUrl,
        body: input.body,
        channelId: attempt.channelId,
        model: input.model,
        provider: attempt.provider,
        signal: input.signal,
      })
    } catch (error) {
      if (error instanceof ProviderChannelDispatchControlError) throw error
      response = input.signal?.aborted
        ? cancelledResponse()
        : safeDispatchFailureResponse()
    }

    await recordHealthSafely(input.recordHealth, {
      channelId: attempt.channelId,
      code: response.ok ? 'dispatch_succeeded' : 'dispatch_failed',
      healthy: response.ok,
    })
    lastResponse = response

    if (
      response.ok ||
      input.signal?.aborted ||
      !isSafeFallbackStatus(response.status) ||
      attemptIndex === attempts.length - 1
    ) {
      return response
    }

    if (input.beforeFallback) {
      const authorized = await authorizeFallback(
        input.beforeFallback,
        Object.freeze({
          attemptIndex,
          channelId: attempt.channelId,
          provider: attempt.provider,
          status: response.status,
        }),
        response,
        input.signal,
      )
      if (!authorized || input.signal?.aborted) return response
    }

    await discardResponseBody(response)
  }

  return lastResponse
}

async function authorizeFallback(
  beforeFallback: NonNullable<ExecuteProviderChannelDispatchPlanInput['beforeFallback']>,
  authorization: ProviderChannelFallbackAuthorization,
  response: Response,
  signal: AbortSignal | undefined,
) {
  if (signal?.aborted) return false

  try {
    const decision = beforeFallback(authorization, response)
    if (!signal) return (await decision) === true

    return await new Promise<boolean>((resolve) => {
      let settled = false
      const finish = (authorized: boolean) => {
        if (settled) return
        settled = true
        signal.removeEventListener('abort', onAbort)
        resolve(authorized)
      }
      const onAbort = () => finish(false)

      signal.addEventListener('abort', onAbort, { once: true })
      if (signal.aborted) {
        finish(false)
        return
      }

      void decision.then(
        (authorized) => finish(authorized === true),
        () => finish(false),
      )
    })
  } catch {
    return false
  }
}

function readMaxAttempts(input: number | undefined) {
  return typeof input === 'number' && Number.isSafeInteger(input) && input > 0
    ? Math.min(input, 64)
    : 64
}

function readAttempts(
  plan: ProviderChannelExecutionPlan,
): readonly ProviderChannelExecutionAttempt[] {
  const descriptor = Object.getOwnPropertyDescriptor(plan, 'attempts')
  return descriptor && Array.isArray(descriptor.value)
    ? descriptor.value as readonly ProviderChannelExecutionAttempt[]
    : []
}

function isSafeFallbackStatus(status: number) {
  return status === 429 || status >= 500
}

async function recordHealthSafely(
  recordHealth: ExecuteProviderChannelDispatchPlanInput['recordHealth'],
  result: ProviderChannelDispatchHealthResult,
) {
  try {
    await recordHealth(Object.freeze(result))
  } catch {
    // Health persistence is advisory and must not replace a provider result or
    // expose recorder errors across the dispatch boundary.
  }
}

async function discardResponseBody(response: Response) {
  try {
    await response.body?.cancel('provider_channel_fallback')
  } catch {
    // The next safe fallback remains available even if body cleanup fails.
  }
}

function safeDispatchFailureResponse() {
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

function cancelledResponse() {
  return Response.json(
    {
      error: {
        code: 'request_cancelled',
        message: 'The request was cancelled.',
        param: null,
        type: 'api_error',
      },
    },
    { status: 499 },
  )
}
