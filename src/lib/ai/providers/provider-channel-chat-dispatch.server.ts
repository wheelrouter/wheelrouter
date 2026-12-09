import type { GatewayModel, ModelRoute } from '#/lib/ai/models'
import { extractProviderChannelRequestContext } from '#/lib/ai/provider-channel-request-context'
import type {
  ChatCompletionBeforeAttempt,
  ChatCompletionBeforeManagedChannelFallback,
} from '#/lib/ai/providers/index.server'
import { executeChatCompletionRoute } from '#/lib/provider-adapters/chat-completions.server'
import {
  attachProviderChannelAttemptAccountingEvidence,
  consumeProviderChannelAttemptAccountingEvidence,
} from '#/lib/provider-channel-attempt-accounting.server'
import {
  ProviderChannelDispatchControlError,
  type ProviderChannelFallbackAuthorization,
} from '#/lib/provider-channel-dispatch-executor.server'
import { createProviderChannelRequestComposer } from '#/lib/provider-channel-request-composer.server'

export type ProviderChannelChatFallbackAuthorization = Parameters<
  ChatCompletionBeforeManagedChannelFallback
>[0]

export type ProviderChannelChatDispatchInput = Readonly<{
  beforeAttempt?: ChatCompletionBeforeAttempt
  beforeFallback?: ChatCompletionBeforeManagedChannelFallback
  body: Readonly<Record<string, unknown>>
  model: GatewayModel
  requestSeed?: string
  route: ModelRoute
  signal?: AbortSignal
}>

/**
 * Adapts a selected managed channel to the existing Chat provider boundary.
 * Multiple channel attempts remain opt-in and require the caller to authorize
 * each fallback against the billing identity of the exact failed dispatch.
 */
export async function dispatchChatCompletionThroughProviderChannel(
  input: ProviderChannelChatDispatchInput,
): Promise<Response | null> {
  const selection = extractProviderChannelRequestContext(input.body, {
    providerOrder: [input.route.provider],
    requestSeed: input.requestSeed,
  })
  const dispatches = new Map<Response, Readonly<{
    attemptIndex: number
    billingAttemptIndex: number | void
    channelId: string
    provider: ModelRoute['provider']
  }>>()
  const compose = createProviderChannelRequestComposer({
    dispatchAttempt: async (attempt) => {
      if (attempt.provider !== input.route.provider) {
        return providerMismatchResponse()
      }

      let billingAttemptIndex: number | void
      try {
        billingAttemptIndex = await input.beforeAttempt?.({
          credential: null,
          model: input.model,
          providerChannelId: attempt.channelId,
          route: input.route,
        })
      } catch (error) {
        throw new ProviderChannelDispatchControlError(error)
      }
      const response = await executeChatCompletionRoute({
        body: input.body as Record<string, unknown>,
        gatewayModelId: input.model.id,
        managedProviderChannel: {
          apiKey: attempt.apiKey,
          baseUrl: attempt.baseUrl,
        },
        route: input.route,
        signal: input.signal,
      })

      const headers = new Headers(response.headers)
      headers.set('x-gateway-provider-channel-id', attempt.channelId)
      if (typeof billingAttemptIndex === 'number') {
        headers.set('x-gateway-billing-attempt-index', String(billingAttemptIndex))
      }
      const dispatchedResponse = new Response(response.body, {
        headers,
        status: response.status,
        statusText: response.statusText,
      })
      const accountingEvidence =
        consumeProviderChannelAttemptAccountingEvidence(
          response,
          attempt.channelId,
        )
      if (accountingEvidence) {
        attachProviderChannelAttemptAccountingEvidence(
          dispatchedResponse,
          accountingEvidence,
        )
      }
      dispatches.set(dispatchedResponse, Object.freeze({
        attemptIndex: dispatches.size,
        billingAttemptIndex,
        channelId: attempt.channelId,
        provider: attempt.provider,
      }))
      return dispatchedResponse
    },
  })

  const beforeFallback = input.beforeFallback
    ? async (
        authorization: ProviderChannelFallbackAuthorization,
        failedResponse?: Response,
      ) => {
        const dispatch = failedResponse
          ? dispatches.get(failedResponse)
          : undefined
        if (
          !dispatch
          || !failedResponse
          || dispatch.attemptIndex !== authorization.attemptIndex
          || dispatch.channelId !== authorization.channelId
          || dispatch.provider !== authorization.provider
          || failedResponse.status !== authorization.status
          || typeof dispatch.billingAttemptIndex !== 'number'
          || !Number.isSafeInteger(dispatch.billingAttemptIndex)
          || dispatch.billingAttemptIndex < 0
        ) {
          return false
        }

        return input.beforeFallback?.(
          Object.freeze({
            ...authorization,
            billingAttemptIndex: dispatch.billingAttemptIndex,
          }),
          failedResponse,
        ) ?? false
      }
    : undefined

  try {
    return await compose({
      ...selection,
      allowedProviders: [input.route.provider],
      ...(beforeFallback ? { beforeFallback } : {}),
      body: input.body,
      maxAttempts: beforeFallback ? 2 : 1,
      model: input.model.id,
      signal: input.signal,
    })
  } catch (error) {
    if (error instanceof ProviderChannelDispatchControlError) {
      throw error.originalError
    }
    throw error
  }
}

function providerMismatchResponse() {
  return Response.json(
    {
      error: {
        code: 'provider_channel_route_mismatch',
        message: 'The provider channel does not match the selected route.',
        param: null,
        type: 'api_error',
      },
    },
    { status: 503 },
  )
}
