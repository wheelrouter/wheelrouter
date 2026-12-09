import type { listProviderIncidents, listProviderStatus } from '#/lib/usage'

export type PublicProviderStatus = Awaited<ReturnType<typeof listProviderStatus>>[number]
export type PublicProviderIncident = Awaited<ReturnType<typeof listProviderIncidents>>[number]
export type PublicStatusSeverity = 'healthy' | 'slow' | 'degraded' | 'ready'

export type PublicStatusSummary = {
  avgLatencyMs: number | null
  completedDayRequests: number
  errorRate: number
  systemStatus: PublicStatusSeverity
  totalProviders: number
}

export function buildPublicStatusSummary(
  providers: Array<PublicProviderStatus>,
  persistedIncidents: Array<PublicProviderIncident>,
): PublicStatusSummary {
  const totalProviders = providers.length
  const completedDayRequests = providers.reduce((sum, provider) => sum + provider.requests, 0)
  const totalErrors = providers.reduce(
    (sum, provider) => sum + Math.round(provider.requests * provider.errorRate),
    0,
  )
  const latencyProviders = providers.filter(
    (provider) => provider.avgLatencyMs !== null,
  )
  const latencyRequests = latencyProviders.reduce(
    (sum, provider) => sum + provider.requests,
    0,
  )
  const weightedLatency =
    latencyRequests > 0
      ? Math.round(
          latencyProviders.reduce(
            (sum, provider) =>
              sum + provider.avgLatencyMs! * provider.requests,
            0,
          ) / latencyRequests,
        )
      : null
  const systemStatus = selectPublicSystemStatus(providers, persistedIncidents)

  return {
    avgLatencyMs: weightedLatency,
    completedDayRequests,
    errorRate: completedDayRequests > 0 ? totalErrors / completedDayRequests : 0,
    systemStatus,
    totalProviders,
  }
}

export function selectPublicSystemStatus(
  providers: Array<PublicProviderStatus>,
  persistedIncidents: Array<PublicProviderIncident>,
): PublicStatusSeverity {
  const activePersistedIncidents = persistedIncidents.filter(
    (incident) => !incident.resolvedAt,
  )

  // Operator-recorded active incidents must override passive traffic telemetry;
  // otherwise the public status card can claim "healthy" during a known outage.
  if (activePersistedIncidents.some((incident) => incident.severity === 'degraded')) {
    return 'degraded'
  }

  if (activePersistedIncidents.some((incident) => incident.severity === 'slow')) {
    return 'slow'
  }

  if (providers.some((provider) => provider.status === 'degraded')) {
    return 'degraded'
  }

  if (providers.some((provider) => provider.status === 'slow')) {
    return 'slow'
  }

  return providers.some((provider) => provider.status === 'healthy') ? 'healthy' : 'ready'
}
