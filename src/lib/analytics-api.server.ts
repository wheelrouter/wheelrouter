import {
  authenticateApiRequest,
  openAIError,
  readOpenAIJsonObjectBody,
} from '#/lib/openai-compatible'

const metrics = [
  'requests',
  'tokens',
  'prompt_tokens',
  'completion_tokens',
  'cost',
  'latency',
]

const dimensions = ['model', 'provider', 'api_key', 'app', 'preset', 'origin']
const granularities = ['hour', 'day', 'week', 'month']
const operators = ['eq', 'neq', 'in', 'not_in', 'gte', 'lte', 'between']

export async function handleAnalyticsMetaRequest(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  return Response.json({
    data: {
      dimensions,
      granularities,
      metrics,
      operators,
    },
  })
}

export async function handleAnalyticsQueryRequest(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const parsed = await readOpenAIJsonObjectBody<Record<string, unknown>>(request)

  if (!parsed.ok) {
    return parsed.response
  }

  if (!Array.isArray(parsed.body.metrics) || parsed.body.metrics.length === 0) {
    return openAIError(
      'metrics must be a non-empty array.',
      400,
      'invalid_metrics',
      'invalid_request_error',
      'metrics',
    )
  }

  return Response.json({
    data: {
      data: [],
      metadata: {
        classifier_dimensions: Array.isArray(parsed.body.classifier_dimensions)
          ? parsed.body.classifier_dimensions
          : [],
        classifier_filters: Array.isArray(parsed.body.classifier_filters)
          ? parsed.body.classifier_filters
          : [],
        dimensions,
        empty: true,
        granularities,
        metrics: parsed.body.metrics,
        operators,
        time_range: parsed.body.time_range ?? null,
      },
    },
  })
}
