import {
  estimateModelMaxCompletionTokens,
  findGatewayModel,
  type GatewayModel,
  type ProviderId,
} from '#/lib/ai/models'
import { gatewayProviders } from '#/lib/ai/providers'

export type OpenRouterEndpointStatus = 0 | -1 | -2 | -3 | -5 | -10

export type GatewayModelEndpoint = {
  name: string
  model_name: string
  context_length: number
  pricing: {
    request: string
    image: string
    image_output: string
    image_token: string
    audio: string
    audio_output: string
    prompt: string
    completion: string
    input_audio_cache: string
    input_cache_read: string
    input_cache_write: string
    internal_reasoning: string
    web_search: string
    discount: number
    input_per_million_usd: number
    output_per_million_usd: number
  }
  provider_name: string
  tag: ProviderId
  quantization: GatewayModel['capabilities']['quantization']
  max_completion_tokens: number
  max_prompt_tokens: number
  supported_parameters: Array<string>
  latency_last_30m: {
    p50: number | null
    p75: number | null
    p90: number | null
    p99: number | null
  }
  throughput_last_30m: {
    p50: number | null
    p75: number | null
    p90: number | null
    p99: number | null
  }
  uptime_last_1d: number | null
  uptime_last_30m: number | null
  uptime_last_5m: number | null
  supports_implicit_caching: boolean
  sample_count: number
  status: OpenRouterEndpointStatus
  telemetry_status: 'observed' | 'sample_insufficient'
  // Internal fields keep the public UI from reparsing OpenRouter-compatible
  // fields. They are stable enough for our app, but API clients should prefer
  // the documented OpenRouter shape above.
  id: string
  provider_id: ProviderId
  model_id: string
  upstream_model: string
  modalities: {
    input: GatewayModel['capabilities']['input']
    output: GatewayModel['capabilities']['output']
  }
  data_policy: 'standard' | 'configurable' | 'zero-data-retention'
  regions: Array<string>
  byok: boolean
  shared_credits: boolean
  zero_data_retention: boolean
}

export type GatewayModelEndpointFilter = {
  byok?: boolean
  dataPolicy?: GatewayModelEndpoint['data_policy']
  provider?: ProviderId
  sharedCredits?: boolean
  status?: OpenRouterEndpointStatus
  zeroDataRetention?: boolean
}

export type GatewayProviderOperationalSignal = {
  latencyLast30m: {
    p50: number | null
    p75: number | null
    p90: number | null
    p99: number | null
  }
  sampleCount?: number
  status: GatewayModelEndpoint['status']
  throughputLast30m: {
    p50: number | null
    p75: number | null
    p90: number | null
    p99: number | null
  }
  uptimeLast30m: number | null
}

export type GatewayProviderOperationalSignals = Partial<
  Record<ProviderId, GatewayProviderOperationalSignal>
>

export function findGatewayModelByPath(author: string, slug: string) {
  return findGatewayModel(`${author}/${slug}`)
}

export function listGatewayModelEndpointRows(
  model: GatewayModel,
  filter: GatewayModelEndpointFilter = {},
  operationalSignals: GatewayProviderOperationalSignals = {},
) {
  const primary = buildEndpoint(
    model,
    model.provider,
    model.upstreamModel,
    operationalSignals,
  )
  const fallbacks = (model.fallbacks ?? []).map((route) => {
    return buildEndpoint(model, route.provider, route.upstreamModel, operationalSignals)
  })
  // A fallback route can target the SAME provider as the primary (same-provider
  // failover to a different upstream model). Those collapse to an identical
  // endpoint id (`${model.id}:${provider}`), which produced a duplicate React
  // key in the model-detail endpoints list and double-counted that provider in
  // the pricing/latency aggregates. Keep one endpoint per id (primary wins).
  const seenEndpointIds = new Set<string>()
  const endpoints = [primary, ...fallbacks].filter((endpoint) => {
    if (seenEndpointIds.has(endpoint.id)) return false
    seenEndpointIds.add(endpoint.id)
    return true
  })

  return endpoints.filter((endpoint) => {
    if (filter.provider && endpoint.tag !== filter.provider) {
      return false
    }

    if (filter.status !== undefined && endpoint.status !== filter.status) {
      return false
    }

    if (
      filter.zeroDataRetention !== undefined &&
      endpoint.zero_data_retention !== filter.zeroDataRetention
    ) {
      return false
    }

    if (filter.byok !== undefined && endpoint.byok !== filter.byok) {
      return false
    }

    if (
      filter.sharedCredits !== undefined &&
      endpoint.shared_credits !== filter.sharedCredits
    ) {
      return false
    }

    if (filter.dataPolicy && endpoint.data_policy !== filter.dataPolicy) {
      return false
    }

    return true
  })
}

export function listGatewayModelEndpoints(
  model: GatewayModel,
  filter: GatewayModelEndpointFilter = {},
  operationalSignals: GatewayProviderOperationalSignals = {},
) {
  const endpoints = listGatewayModelEndpointRows(model, filter, operationalSignals)
  const inputModalities = model.capabilities.input
  const outputModalities = model.capabilities.output

  // Endpoint ordering is an API contract: primary first, then fallback routes
  // in the same order the router will evaluate them for OpenRouter-style
  // provider failover.
  const summary = summarizeEndpoints(endpoints)

  return {
    data: {
      id: model.id,
      name: model.name,
      created: 0,
      description: `${model.name} served through WheelRouter-compatible provider endpoints.`,
      architecture: {
        input_modalities: inputModalities,
        output_modalities: outputModalities,
        modality: `${inputModalities.join('+')}->${outputModalities.join('+')}`,
        tokenizer: 'unknown',
        instruct_type: null,
      },
      summary,
      endpoints,
    },
  }
}

function summarizeEndpoints(endpoints: Array<GatewayModelEndpoint>) {
  const available = endpoints.filter((endpoint) => endpoint.status === 0)
  const observedAvailable = available.filter(
    (endpoint) => endpoint.telemetry_status === 'observed',
  )
  const observedUnavailable = endpoints.filter(
    (endpoint) =>
      endpoint.status !== 0 && endpoint.telemetry_status === 'observed',
  )
  const sampleInsufficient = endpoints.filter(
    (endpoint) => endpoint.telemetry_status === 'sample_insufficient',
  )
  const lowestInputPrice = minOrNull(
    endpoints.map((endpoint) => endpoint.pricing.input_per_million_usd),
  )
  const lowestOutputPrice = minOrNull(
    endpoints.map((endpoint) => endpoint.pricing.output_per_million_usd),
  )

  // Keep the summary derived from the public endpoint rows. This gives clients
  // a cheap preflight object without introducing a second source of truth for
  // status, privacy, or pricing metadata.
  return {
    total_endpoints: endpoints.length,
    available_endpoints: available.length,
    unavailable_endpoints: endpoints.length - available.length,
    observed_available_endpoints: observedAvailable.length,
    observed_unavailable_endpoints: observedUnavailable.length,
    sample_insufficient_endpoints: sampleInsufficient.length,
    zdr_endpoints: endpoints.filter((endpoint) => endpoint.zero_data_retention).length,
    byok_endpoints: endpoints.filter((endpoint) => endpoint.byok).length,
    shared_credit_endpoints: endpoints.filter((endpoint) => endpoint.shared_credits)
      .length,
    best_latency_p50: minOrNull(
      observedAvailable.map((endpoint) => endpoint.latency_last_30m.p50),
    ),
    lowest_input_price_per_million_usd: lowestInputPrice,
    lowest_output_price_per_million_usd: lowestOutputPrice,
    data_policies: Array.from(
      new Set(endpoints.map((endpoint) => endpoint.data_policy)),
    ),
    providers: Array.from(new Set(endpoints.map((endpoint) => endpoint.tag))),
  }
}

function minOrNull(values: Array<number | null | undefined>) {
  const finiteValues = values.filter(
    (value): value is number => typeof value === 'number' && Number.isFinite(value),
  )

  return finiteValues.length > 0 ? Math.min(...finiteValues) : null
}

function buildEndpoint(
  model: GatewayModel,
  providerId: ProviderId,
  upstreamModel: string,
  operationalSignals: GatewayProviderOperationalSignals,
): GatewayModelEndpoint {
  const provider = gatewayProviders.find((item) => item.id === providerId)
  const supportedParameters = model.supportedParameters
  const operationalSignal = operationalSignals[providerId]
  const telemetryObserved =
    operationalSignal !== undefined &&
    (operationalSignal.latencyLast30m.p50 !== null ||
      operationalSignal.throughputLast30m.p50 !== null ||
      operationalSignal.uptimeLast30m !== null)
  const emptyPercentiles = {
    p50: null,
    p75: null,
    p90: null,
    p99: null,
  }
  const latencyLast30m = telemetryObserved
    ? operationalSignal.latencyLast30m
    : emptyPercentiles
  const throughputLast30m = telemetryObserved
    ? operationalSignal.throughputLast30m
    : emptyPercentiles

  return {
    name: `${provider?.name ?? providerId}: ${model.name}`,
    model_name: model.name,
    context_length: model.capabilities.contextWindow,
    pricing: {
      // OpenRouter exposes token-unit prices as strings. Keep those fields for
      // client compatibility while preserving explicit per-million USD numbers
      // for human-facing pages and internal cost math.
      request: '0',
      image: '0',
      image_output: '0',
      image_token: '0',
      audio: '0',
      audio_output: '0',
      prompt: formatPerTokenUsd(model.pricing.inputPerMillionUsd),
      completion: formatPerTokenUsd(model.pricing.outputPerMillionUsd),
      input_audio_cache: '0',
      input_cache_read: '0',
      input_cache_write: '0',
      internal_reasoning: '0',
      web_search: '0',
      discount: 0,
      input_per_million_usd: model.pricing.inputPerMillionUsd,
      output_per_million_usd: model.pricing.outputPerMillionUsd,
    },
    provider_name: provider?.name ?? providerId,
    tag: providerId,
    quantization: model.capabilities.quantization ?? 'unknown',
    max_completion_tokens: estimateModelMaxCompletionTokens(model),
    max_prompt_tokens: model.capabilities.contextWindow,
    supported_parameters: supportedParameters,
    latency_last_30m: latencyLast30m,
    throughput_last_30m: throughputLast30m,
    uptime_last_1d: null,
    uptime_last_30m: telemetryObserved
      ? operationalSignal.uptimeLast30m
      : null,
    uptime_last_5m: null,
    supports_implicit_caching: Boolean(provider?.features.implicitCaching),
    sample_count: operationalSignal?.sampleCount ?? 0,
    status: operationalSignal?.status ?? (provider ? 0 : -1),
    telemetry_status: telemetryObserved ? 'observed' : 'sample_insufficient',
    id: `${model.id}:${providerId}`,
    provider_id: providerId,
    model_id: model.id,
    upstream_model: upstreamModel,
    modalities: {
      input: model.capabilities.input,
      output: model.capabilities.output,
    },
    data_policy: provider?.dataPolicy ?? 'standard',
    regions: provider?.regions ?? [],
    byok: provider?.features.byok ?? false,
    shared_credits: provider?.features.sharedCredits ?? false,
    zero_data_retention: provider?.features.zeroDataRetention ?? false,
  }
}

function formatPerTokenUsd(pricePerMillionUsd: number) {
  const value = (pricePerMillionUsd / 1_000_000).toFixed(12).replace(/0+$/, '')

  return value.endsWith('.') ? `${value}0` : value
}
