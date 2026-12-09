export type GenerationRouteAttempt = {
  errorType?: string
  isByok?: boolean
  latencyMs?: number
  model: string
  provider: string
  providerAttempts?: number
  providerCode?: string
  reason: string
  retryAfterSeconds?: number
  routedServiceTier?: string
  source?: 'fallback' | 'prioritized' | 'shared'
  status: number
  upstreamId?: string
}

export function createGenerationRouteAttempts(input: {
  attempts: Array<{
    byok?: boolean
    errorType?: string
    latencyMs?: number
    providerAttempts?: number
    providerCode?: string
    retryAfterSeconds?: number
    serviceTier?: string
    source?: 'fallback' | 'prioritized' | 'shared'
    status: number
    upstreamId?: string
  }>
  model: string
  provider: string
}): Array<GenerationRouteAttempt> {
  return input.attempts.map((attempt) =>
    withOptionalAttemptMetadata(
      {
        model: input.model,
        provider: input.provider,
        reason: readRouteAttemptReason(attempt.status),
        status: attempt.status,
      },
      attempt,
    ),
  )
}

const MAX_ROUTE_ATTEMPTS = 20

export function serializeGenerationRouteAttempts(
  input: string | null | undefined,
) {
  const attempts = parseGenerationRouteAttempts(input)
  return attempts.length > 0 ? JSON.stringify(attempts) : null
}

export function parseGenerationRouteAttempts(
  input: string | null | undefined,
): Array<GenerationRouteAttempt> {
  if (!input) {
    return []
  }

  try {
    const value: unknown = JSON.parse(input)
    if (!Array.isArray(value)) {
      return []
    }

    return value.slice(0, MAX_ROUTE_ATTEMPTS).flatMap((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return []
      }

      const row = item as Record<string, unknown>
      const model = readBoundedString(row.model, 200)
      const provider = readBoundedString(row.provider, 100)
      const reason = readBoundedString(row.reason, 200)
      const status = readHttpStatus(row.status)

      if (!model || !provider || !reason || status === null) {
        return []
      }

      return [
        withOptionalAttemptMetadata(
          { model, provider, reason, status },
          {
            byok:
              typeof row.isByok === 'boolean'
                ? row.isByok
                : typeof row.byok === 'boolean'
                  ? row.byok
                  : undefined,
            errorType: readBoundedString(row.errorType, 100) ?? undefined,
            latencyMs: readNonNegativeInteger(row.latencyMs) ?? undefined,
            providerAttempts:
              readBoundedPositiveInteger(row.providerAttempts, 100) ??
              undefined,
            providerCode: readBoundedString(row.providerCode, 100) ?? undefined,
            retryAfterSeconds:
              readBoundedNonNegativeInteger(row.retryAfterSeconds, 86_400) ??
              undefined,
            serviceTier:
              readBoundedString(row.routedServiceTier, 100) ??
              readBoundedString(row.serviceTier, 100) ??
              undefined,
            source: readAttemptSource(row.source) ?? undefined,
            upstreamId: readBoundedString(row.upstreamId, 200) ?? undefined,
          },
        ),
      ]
    })
  } catch {
    return []
  }
}

export function toOpenRouterProviderResponses(
  attempts: Array<GenerationRouteAttempt>,
) {
  return attempts.length > 0
    ? attempts.map((attempt) => ({
        ...(attempt.isByok === undefined ? {} : { is_byok: attempt.isByok }),
        ...(attempt.latencyMs === undefined
          ? {}
          : { latency: attempt.latencyMs }),
        model_permaslug: attempt.model,
        provider_name: attempt.provider,
        ...(attempt.routedServiceTier
          ? { routed_service_tier: attempt.routedServiceTier }
          : {}),
        status: attempt.status,
        ...(attempt.upstreamId ? { upstream_id: attempt.upstreamId } : {}),
      }))
    : null
}

function withOptionalAttemptMetadata(
  attempt: GenerationRouteAttempt,
  metadata: {
    byok?: boolean
    errorType?: string
    latencyMs?: number
    providerAttempts?: number
    providerCode?: string
    retryAfterSeconds?: number
    serviceTier?: string
    source?: 'fallback' | 'prioritized' | 'shared'
    upstreamId?: string
  },
): GenerationRouteAttempt {
  const errorType = readBoundedString(metadata.errorType, 100)
  const latencyMs = readNonNegativeInteger(metadata.latencyMs)
  const providerAttempts = readBoundedPositiveInteger(
    metadata.providerAttempts,
    100,
  )
  const providerCode =
    attempt.status === 500
      ? null
      : readBoundedString(metadata.providerCode, 100)
  const retryAfterSeconds = readBoundedNonNegativeInteger(
    metadata.retryAfterSeconds,
    86_400,
  )
  const routedServiceTier = readBoundedString(metadata.serviceTier, 100)
  const source = readAttemptSource(metadata.source)
  const upstreamId = readBoundedString(metadata.upstreamId, 200)

  return {
    ...attempt,
    ...(errorType ? { errorType } : {}),
    ...(typeof metadata.byok === 'boolean' ? { isByok: metadata.byok } : {}),
    ...(latencyMs === null ? {} : { latencyMs }),
    ...(providerAttempts === null ? {} : { providerAttempts }),
    ...(providerCode ? { providerCode } : {}),
    ...(retryAfterSeconds === null ? {} : { retryAfterSeconds }),
    ...(routedServiceTier ? { routedServiceTier } : {}),
    ...(source ? { source } : {}),
    ...(upstreamId ? { upstreamId } : {}),
  }
}

function readAttemptSource(input: unknown) {
  return input === 'fallback' ||
    input === 'prioritized' ||
    input === 'shared'
    ? input
    : null
}

function readBoundedString(input: unknown, maxLength: number) {
  if (typeof input !== 'string') {
    return null
  }

  const value = input.trim()
  return value && value.length <= maxLength ? value : null
}

function readHttpStatus(input: unknown) {
  return Number.isInteger(input) && Number(input) >= 100 && Number(input) <= 599
    ? Number(input)
    : null
}

function readNonNegativeInteger(input: unknown) {
  return Number.isInteger(input) && Number(input) >= 0 ? Number(input) : null
}

function readBoundedPositiveInteger(input: unknown, max: number) {
  return Number.isInteger(input) && Number(input) >= 1 && Number(input) <= max
    ? Number(input)
    : null
}

function readBoundedNonNegativeInteger(input: unknown, max: number) {
  return Number.isInteger(input) && Number(input) >= 0 && Number(input) <= max
    ? Number(input)
    : null
}

function readRouteAttemptReason(status: number) {
  if (status >= 200 && status < 300) {
    return 'selected'
  }

  if (status === 429) {
    return 'rate_limited'
  }

  if (status >= 500) {
    return 'upstream_error'
  }

  return 'terminal_error'
}
