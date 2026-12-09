/*
 * data-policy-routing.ts — pure mapping from a user's account data policy
 * (the Privacy toggles) to OpenAI-compatible provider routing defaults, plus a
 * request-wins merge into the request body. No DB / no server imports so it is
 * unit-testable in isolation. Consumed by the gateway request path
 * (createChatCompletionForModel) to enforce the persisted privacy preferences.
 *
 * Mapping is intentionally conservative because the routing layer exposes a
 * single global `zdr` boolean + `data_collection` ('allow' | 'deny'), which is
 * coarser than OpenRouter's per-provider ZDR toggles:
 *   - data_collection: 'deny'  when the user disallows training on BOTH paid and
 *     free endpoints (paidTrain === false && freeTrain === false).
 *   - zdr: true  only when the broad "non-frontier requires ZDR" toggle is on
 *     (the per-vendor ZDR toggles are finer-grained than the global flag can
 *     express, so they are not force-mapped to the global boolean here).
 * In all cases an explicit value in the request body wins over the account
 * default.
 */

export type DataPolicyInput = {
  paidTrain: boolean
  freeTrain: boolean
  zdrNonFrontier: boolean
  zdrAnthropic?: boolean
  zdrGoogle?: boolean
  zdrOpenAI?: boolean
  allowedProviders?: Array<string>
  ignoredProviders?: Array<string>
}

export function dataPolicyDisablesResponseCache(
  policy: DataPolicyInput,
  requestedProviders: Array<string>,
) {
  if (
    policy.zdrNonFrontier &&
    requestedProviders.some(
      (provider) =>
        provider !== 'openai' &&
        provider !== 'anthropic' &&
        provider !== 'gemini',
    )
  ) {
    return true
  }

  return requestedProviders.some((provider) => {
    if (provider === 'anthropic') return policy.zdrAnthropic === true
    if (provider === 'gemini') return policy.zdrGoogle === true
    if (provider === 'openai') return policy.zdrOpenAI === true
    return false
  })
}

export type ProviderDataDefaults = {
  data_collection?: 'deny'
  zdr?: true
  only?: Array<string>
  ignore?: Array<string>
}

export function dataPolicyToProviderDefaults(
  policy: DataPolicyInput,
): ProviderDataDefaults {
  const defaults: ProviderDataDefaults = {}
  if (!policy.paidTrain && !policy.freeTrain) {
    defaults.data_collection = 'deny'
  }
  if (policy.zdrNonFrontier) {
    defaults.zdr = true
  }
  if (policy.allowedProviders && policy.allowedProviders.length > 0) {
    defaults.only = policy.allowedProviders
  }
  if (policy.ignoredProviders && policy.ignoredProviders.length > 0) {
    defaults.ignore = policy.ignoredProviders
  }
  return defaults
}

// Merge account defaults into the request's `provider` options. The request
// always wins: a default is only applied when the request did not specify that
// option (checking both snake_case and camelCase, mirroring readProviderOptions).
export function applyProviderDataDefaults(
  body: Record<string, unknown>,
  defaults: ProviderDataDefaults,
): Record<string, unknown> {
  if (
    defaults.data_collection === undefined &&
    defaults.zdr === undefined &&
    defaults.only === undefined &&
    defaults.ignore === undefined
  ) {
    return body
  }

  const existing =
    body.provider &&
    typeof body.provider === 'object' &&
    !Array.isArray(body.provider)
      ? { ...(body.provider as Record<string, unknown>) }
      : {}

  if (
    defaults.data_collection !== undefined &&
    existing.data_collection === undefined &&
    existing.dataCollection === undefined
  ) {
    existing.data_collection = defaults.data_collection
  }

  if (defaults.zdr !== undefined) {
    // Account ZDR is a minimum privacy policy. Requests cannot downgrade it.
    existing.zdr = true
  }

  if (defaults.only !== undefined && existing.only === undefined) {
    existing.only = defaults.only
  }

  if (defaults.ignore !== undefined && existing.ignore === undefined) {
    existing.ignore = defaults.ignore
  }

  return { ...body, provider: existing }
}
