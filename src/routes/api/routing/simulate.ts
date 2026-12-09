import { createFileRoute } from '@tanstack/react-router'

import {
  createRouterExplanation,
  readProviderPolicyForMetadata,
} from '#/lib/ai/chat-completions-api.server'
import { findGatewayModel, type ModelRoute } from '#/lib/ai/models'
import {
  API_ERROR_CODES,
  apiErrorResponse,
  readJsonObjectBody,
  unauthorizedResponse,
} from '#/lib/http-json'
import {
  describeProviderRouteForSimulation,
  explainProviderRouteCandidates,
  resolveProviderRoutes,
} from '#/lib/routing-policy/provider-routing'
import {
  formatRouteFilterReason,
  getRouteFilterActions,
} from '#/lib/routing-policy/route-filter-reasons'
import { readCurrentSession } from '#/lib/session.server'

type RoutingSimulationBody = {
  model?: unknown
  provider?: unknown
  response_format?: unknown
  stream?: unknown
  tools?: unknown
}

export const Route = createFileRoute('/api/routing/simulate')({
  server: {
    handlers: {
      POST: handlePost,
    },
  },
})

async function handlePost({ request }: { request: Request }) {
  const session = await readCurrentSession()

  if (!session) {
    return unauthorizedResponse()
  }

  const parsed = await readJsonObjectBody<RoutingSimulationBody>(request)

  if (!parsed.ok) {
    return parsed.response
  }

  const body = parsed.body
  const model = findGatewayModel(body.model)

  if (!model) {
    return apiErrorResponse(API_ERROR_CODES.modelNotFound, 'Model not found', 400)
  }

  const { getProviderOperationalSignals } = await import('#/lib/usage.server')
  const operationalSignals = await getProviderOperationalSignals()
  const routingPolicy = readProviderPolicyForMetadata(body.provider)
  const routes = resolveProviderRoutes({
    body: {
      model: model.id,
      provider: body.provider,
      response_format: body.response_format,
      stream: body.stream,
      tools: body.tools,
    },
    configuredFallbacks: null,
    model,
    operationalSignals,
  })
  const routeDiagnostics = explainProviderRouteCandidates({
    body: {
      model: model.id,
      provider: body.provider,
      response_format: body.response_format,
      stream: body.stream,
      tools: body.tools,
    },
    configuredFallbacks: null,
    model,
    operationalSignals,
  })
  const serializedRoutes = routes.map((route: ModelRoute, index: number) => {
    const signal = operationalSignals[route.provider]
    const snapshot = describeProviderRouteForSimulation(route, {
      body: {
        provider: body.provider,
      },
      operationalSignals,
    })

    return {
      index,
      latency_ms:
        signal?.latencyLast30m.p50 == null
          ? null
          : Math.round(signal.latencyLast30m.p50 * 1000),
      pricing: snapshot.pricing,
      provider: route.provider,
      routing_signals: snapshot.routing_signals,
      selected: index === 0,
      throughput_tokens_per_second: signal?.throughputLast30m.p50 ?? null,
      upstream_model: route.upstreamModel,
      uptime_last_30m: signal?.uptimeLast30m ?? null,
    }
  })
  const filteredRoutes = routeDiagnostics
    .filter((route) => !route.eligible)
    .map((route) => {
      const snapshot = describeProviderRouteForSimulation(route, {
        body: {
          provider: body.provider,
        },
        operationalSignals,
      })

      return {
        pricing: snapshot.pricing,
        provider: route.provider,
        reasons: route.reasons,
        routing_signals: snapshot.routing_signals,
        suggested_actions: getRouteFilterActions(route.reasons),
        upstream_model: route.upstreamModel,
      }
    })
  const explanation = createRouterExplanation({
    requestedModel: model.id,
    routeCount: routes.length,
    selectedProvider: routes[0]?.provider ?? null,
  })
  const supportDiagnostic = buildRoutingSupportDiagnostic({
    filteredRoutes,
    modelId: model.id,
    routes: serializedRoutes,
    routingPolicy,
    strategy: explanation.strategy,
    summary: explanation.summary,
  })

  return Response.json({
    object: 'router.simulation',
    model: model.id,
    filtered_routes: filteredRoutes,
    routing_policy: routingPolicy,
    selected: routes[0] ?? null,
    route_count: routes.length,
    routes: serializedRoutes,
    strategy: explanation.strategy,
    summary: explanation.summary,
    support_diagnostic: supportDiagnostic,
  })
}

type SerializedSimulationRoute = {
  index: number
  latency_ms: number | null
  pricing: ReturnType<typeof describeProviderRouteForSimulation>['pricing']
  provider: ModelRoute['provider']
  routing_signals: ReturnType<
    typeof describeProviderRouteForSimulation
  >['routing_signals']
  selected: boolean
  throughput_tokens_per_second: number | null
  upstream_model: string
  uptime_last_30m: number | null
}

type SerializedFilteredSimulationRoute = {
  pricing: ReturnType<typeof describeProviderRouteForSimulation>['pricing']
  provider: ModelRoute['provider']
  reasons: Array<string>
  routing_signals: ReturnType<
    typeof describeProviderRouteForSimulation
  >['routing_signals']
  suggested_actions: Array<string>
  upstream_model: string
}

function buildRoutingSupportDiagnostic(input: {
  filteredRoutes: Array<SerializedFilteredSimulationRoute>
  modelId: string
  routes: Array<SerializedSimulationRoute>
  routingPolicy: ReturnType<typeof readProviderPolicyForMetadata>
  strategy: string
  summary: string
}) {
  const selectedRoute = input.routes.find((route) => route.selected) ?? null
  const candidateRoutes = input.routes.map((route) => ({
    health: formatRouteHealthForSupport(route),
    index: route.index,
    pricing: formatPricingForSupport(route.pricing),
    provider: route.provider,
    routing_signals: formatSignalsForSupport(route.routing_signals),
    selected: route.selected,
    upstream_model: route.upstream_model,
  }))
  const filteredRoutes = input.filteredRoutes.map((route) => ({
    pricing: formatPricingForSupport(route.pricing),
    provider: route.provider,
    reason_labels: route.reasons.map(formatRouteFilterReason),
    reasons: route.reasons,
    routing_signals: formatSignalsForSupport(route.routing_signals),
    suggested_actions: route.suggested_actions,
    upstream_model: route.upstream_model,
  }))
  const capFailures = [
    ...candidateRoutes.filter((route) => route.pricing.max_price_exceeded),
    ...filteredRoutes.filter((route) => route.pricing.max_price_exceeded),
  ].map((route) => ({
    provider: route.provider,
    summary: route.pricing.exceeded_summary,
    upstream_model: route.upstream_model,
  }))
  const reasonActions = getRouteFilterActions(
    input.filteredRoutes.flatMap((route) => route.reasons),
  )
  const nextActions =
    reasonActions.length > 0
      ? [
          ...reasonActions,
          'Use routing_signals.source to distinguish measured telemetry from unavailable metrics.',
        ]
      : [
          'Use selected_route plus candidate_routes as support evidence.',
          'Compare pricing input/output rates before changing max_price or provider sort.',
          'Use routing_signals.source to explain latency/throughput ranking.',
        ]

  return {
    candidate_routes: candidateRoutes,
    cap_failures: capFailures,
    filtered_routes: filteredRoutes,
    markdown: buildRoutingSupportMarkdown({
      candidateRoutes,
      filteredRoutes,
      modelId: input.modelId,
      nextActions,
      routingPolicy: input.routingPolicy,
      selectedRoute,
      strategy: input.strategy,
      summary: input.summary,
    }),
    next_actions: nextActions,
    selected_route: selectedRoute
      ? {
          health: formatRouteHealthForSupport(selectedRoute),
          pricing: formatPricingForSupport(selectedRoute.pricing),
          provider: selectedRoute.provider,
          routing_signals: formatSignalsForSupport(
            selectedRoute.routing_signals,
          ),
          upstream_model: selectedRoute.upstream_model,
        }
      : null,
  }
}

function formatPricingForSupport(
  pricing: ReturnType<typeof describeProviderRouteForSimulation>['pricing'],
) {
  return {
    exceeded_summary:
      pricing.exceeded.length > 0
        ? pricing.exceeded
            .map(
              (entry) =>
                `${entry.dimension} ${formatUsdPerMillion(entry.actual)} > ${formatUsdPerMillion(entry.max)}`,
            )
            .join('; ')
        : null,
    input: formatUsdPerMillion(pricing.input_per_million_usd),
    max_price_exceeded: pricing.max_price_exceeded,
    output: formatUsdPerMillion(pricing.output_per_million_usd),
    pricing_available: pricing.pricing_available,
  }
}

function formatSignalsForSupport(
  signals: ReturnType<
    typeof describeProviderRouteForSimulation
  >['routing_signals'],
) {
  return {
    latency: signals.latency_ms === null ? null : `${signals.latency_ms} ms`,
    source: signals.source,
    summary: [
      signals.source,
      signals.latency_ms === null ? null : `${signals.latency_ms} ms`,
      signals.throughput_tokens_per_second === null
        ? null
        : `${signals.throughput_tokens_per_second} tps`,
      signals.uptime_last_30m === null
        ? null
        : `${signals.uptime_last_30m}% uptime`,
    ]
      .filter(Boolean)
      .join(' · '),
    throughput:
      signals.throughput_tokens_per_second === null
        ? null
        : `${signals.throughput_tokens_per_second} tps`,
    uptime:
      signals.uptime_last_30m === null ? null : `${signals.uptime_last_30m}%`,
  }
}

function formatRouteHealthForSupport(route: SerializedSimulationRoute) {
  return [
    route.routing_signals.latency_ms === null
      ? route.latency_ms === null
        ? null
        : `${route.latency_ms} ms latency`
      : `${route.routing_signals.latency_ms} ms latency`,
    route.routing_signals.throughput_tokens_per_second === null
      ? route.throughput_tokens_per_second === null
        ? null
        : `${route.throughput_tokens_per_second} tps`
      : `${route.routing_signals.throughput_tokens_per_second} tps`,
    route.routing_signals.uptime_last_30m === null
      ? route.uptime_last_30m === null
        ? null
        : `${route.uptime_last_30m}% uptime`
      : `${route.routing_signals.uptime_last_30m}% uptime`,
  ]
    .filter(Boolean)
    .join(' · ') || 'health warming up'
}

function buildRoutingSupportMarkdown(input: {
  candidateRoutes: Array<{
    health: string
    pricing: ReturnType<typeof formatPricingForSupport>
    provider: string
    routing_signals: ReturnType<typeof formatSignalsForSupport>
    selected: boolean
    upstream_model: string
  }>
  filteredRoutes: Array<{
    pricing: ReturnType<typeof formatPricingForSupport>
    provider: string
    reason_labels: Array<string>
    routing_signals: ReturnType<typeof formatSignalsForSupport>
    suggested_actions: Array<string>
    upstream_model: string
  }>
  modelId: string
  nextActions: Array<string>
  routingPolicy: ReturnType<typeof readProviderPolicyForMetadata>
  selectedRoute: SerializedSimulationRoute | null
  strategy: string
  summary: string
}) {
  return [
    '# WheelRouter routing support diagnostic',
    `model: ${input.modelId}`,
    `selected: ${
      input.selectedRoute
        ? `${input.selectedRoute.provider}:${input.selectedRoute.upstream_model}`
        : 'none'
    }`,
    `strategy: ${input.strategy}`,
    `summary: ${input.summary}`,
    '',
    '## Candidate routes',
    ...(input.candidateRoutes.length > 0
      ? input.candidateRoutes.map(
          (route, index) =>
            `- ${index + 1}. ${route.provider}:${route.upstream_model}` +
            `${route.selected ? ' [selected]' : ''}` +
            ` - ${route.health}` +
            ` - pricing: ${route.pricing.input} input / ${route.pricing.output} output` +
            ` - signals: ${route.routing_signals.summary}` +
            (route.pricing.exceeded_summary
              ? ` - cap: ${route.pricing.exceeded_summary}`
              : ''),
        )
      : ['- none']),
    '',
    '## Filtered routes',
    ...(input.filteredRoutes.length > 0
      ? input.filteredRoutes.map(
          (route) =>
            `- ${route.provider}:${route.upstream_model}` +
            ` - ${route.reason_labels.join('; ')}` +
            ` - actions: ${route.suggested_actions.join('; ')}` +
            ` - pricing: ${route.pricing.input} input / ${route.pricing.output} output` +
            ` - signals: ${route.routing_signals.summary}` +
            (route.pricing.exceeded_summary
              ? ` - cap: ${route.pricing.exceeded_summary}`
              : ''),
        )
      : ['- none']),
    '',
    '## Next actions',
    ...input.nextActions.map((action) => `- ${action}`),
    '',
    '## Routing policy',
    JSON.stringify(input.routingPolicy, null, 2),
  ].join('\n')
}

function formatUsdPerMillion(value: number | null) {
  if (value === null) {
    return 'n/a'
  }

  return `$${value.toFixed(value >= 1 ? 2 : 4)}/M`
}
