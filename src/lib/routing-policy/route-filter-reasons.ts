export const routeFilterReasonLabels = {
  data_policy_mismatch: 'Data policy requires a stricter provider',
  distillable_text_required: 'Distillable-text policy not supported',
  max_price_exceeded: 'Price cap would be exceeded',
  model_parameter_unsupported: 'Requested parameter is unsupported',
  prompt_cache_control_unsupported: 'Prompt cache control is unsupported',
  provider_capability_missing: 'Provider capability is missing',
  provider_ignored: 'Provider is ignored by policy',
  provider_not_in_only: 'Provider is outside the only list',
  provider_not_in_order: 'Provider is outside the order list',
  provider_unavailable: 'Provider is currently unavailable',
  quantization_mismatch: 'Quantization does not match policy',
} as const

export type RouteFilterReasonCode = keyof typeof routeFilterReasonLabels

export const routeFilterReasonActions = {
  data_policy_mismatch:
    'Use a ZDR-capable route or relax data_collection/zdr for non-sensitive traffic.',
  distillable_text_required: 'Choose a provider that supports distillable text.',
  max_price_exceeded:
    'Raise max_price or choose a cheaper model/provider before retrying the request.',
  model_parameter_unsupported:
    'Remove unsupported request parameters or route to a model that explicitly supports them.',
  prompt_cache_control_unsupported:
    'Disable cache_control or use an Anthropic cache route.',
  provider_capability_missing:
    'Pick a provider with the requested tool or JSON capability.',
  provider_ignored:
    'Relax provider.ignore or pick another provider if the user intentionally blocked this route.',
  provider_not_in_only:
    'Add the provider to only or clear the provider-only constraint.',
  provider_not_in_order:
    'Add the provider to order or remove the custom order constraint.',
  provider_unavailable:
    'Check the provider status page and recent health before escalating to provider support.',
  quantization_mismatch: 'Relax quantizations or choose a matching model.',
} satisfies Record<RouteFilterReasonCode, string>

export const routeFilterReasonExamples = {
  data_policy_mismatch:
    'provider.zdr=true excludes an endpoint that does not advertise zero-data-retention support.',
  distillable_text_required:
    'The request requires distillable text, but this endpoint does not publish that capability.',
  max_price_exceeded:
    'provider.max_price.completion is below the endpoint output-token price.',
  model_parameter_unsupported:
    'provider.require_parameters=true excludes an endpoint that does not support a requested parameter.',
  prompt_cache_control_unsupported:
    'The request includes cache_control, but the endpoint has no certified prompt-cache support.',
  provider_capability_missing:
    'The request includes tools or JSON output, but the endpoint lacks that capability.',
  provider_ignored:
    'provider.ignore includes this provider slug.',
  provider_not_in_only:
    'provider.only names other providers and excludes this provider.',
  provider_not_in_order:
    'A strict provider.order excludes routes that are not listed.',
  provider_unavailable:
    'The endpoint is disabled or currently fails the provider health check.',
  quantization_mismatch:
    'provider.quantizations does not include the endpoint quantization.',
} satisfies Record<RouteFilterReasonCode, string>

export const routeFilterReasonCatalog = Object.entries(routeFilterReasonLabels).map(
  ([code, label]) => {
    const reasonCode = code as RouteFilterReasonCode

    return {
      action: routeFilterReasonActions[reasonCode],
      code: reasonCode,
      example: routeFilterReasonExamples[reasonCode],
      label,
    }
  },
)

type RouteFilterReasonTranslator = (key: string) => string

export function localizeRouteFilterReasonCatalog(
  translate: RouteFilterReasonTranslator,
) {
  return routeFilterReasonCatalog.map((reason) => ({
    ...reason,
    action: translate(`routing.filterReason.${reason.code}.action`),
    example: translate(`routing.filterReason.${reason.code}.example`),
    label: translate(`routing.filterReason.${reason.code}.label`),
  }))
}

export const routeDiagnosticHeaders = [
  {
    description: 'Immutable usage event id for generation metadata lookup.',
    name: 'x-generation-id',
  },
  {
    description: 'Selected upstream provider for support and routing diagnostics.',
    name: 'x-gateway-provider',
  },
  {
    description:
      'Safe route accounting summary, for example available=2, selected=openai, attempt=1, filtered=1, fallback=false.',
    name: 'x-gateway-route-summary',
  },
  {
    description:
      'Comma-separated provider:model route order considered by the gateway.',
    name: 'x-gateway-route-trace',
  },
  {
    description: 'Selected upstream model id after gateway routing.',
    name: 'x-gateway-upstream-model',
  },
  {
    description: 'Compact JSON route attempt list with provider, model, status, and reason.',
    name: 'x-gateway-route-attempts',
  },
  {
    description: 'Compact JSON list of filtered provider routes and policy rejection reasons.',
    name: 'x-gateway-filtered-routes',
  },
] as const

export function formatRouteFilterReason(reason: string) {
  return (
    routeFilterReasonLabels[reason as RouteFilterReasonCode] ??
    reason
  )
}

export function getRouteFilterReasonAction(reason: string) {
  return (
    routeFilterReasonActions[reason as RouteFilterReasonCode] ??
    `Review the raw routing reason ${reason} before changing provider policy.`
  )
}

export function getRouteFilterActions(reasons: Array<string>) {
  return [...new Set(reasons.map(getRouteFilterReasonAction))]
}
