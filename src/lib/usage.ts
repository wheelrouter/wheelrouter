import { createServerFn } from '@tanstack/react-start'

export const getUsageSummary = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { getUsageSummaryForCurrentUser } = await import('#/lib/usage.server')
    return getUsageSummaryForCurrentUser()
  },
)

export const listUsageEvents = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listUsageEventsForCurrentUser } = await import('#/lib/usage.server')
    return listUsageEventsForCurrentUser()
  },
)

export const getGenerationMetadata = createServerFn({ method: 'GET' })
  .validator((input: { generationId: string }) => input)
  .handler(async ({ data }) => {
    const { getGenerationForCurrentUser } = await import('#/lib/usage.server')
    return getGenerationForCurrentUser(data)
  })

export const getGenerationDetail = createServerFn({ method: 'GET' })
  .validator((input: { generationId: string }) => input)
  .handler(async ({ data }) => {
    const [
      { getGenerationForUser },
      { listGenerationFeedbackForUser },
      { readCurrentSession },
    ] = await Promise.all([
      import('#/lib/usage.server'),
      import('#/lib/generation-feedback.server'),
      import('#/lib/session.server'),
    ])
    const session = await readCurrentSession()

    if (!session) {
      throw new Response('Unauthorized', { status: 401 })
    }

    const generation = await getGenerationForUser({
      generationId: data.generationId,
      userId: session.user.id,
    })
    const feedback = generation
      ? await listGenerationFeedbackForUser({
          generationId: data.generationId,
          userId: session.user.id,
        })
      : []
    const recovery = generation
      ? (
          await import('#/lib/generation-playground-recovery')
        ).buildGenerationPlaygroundRecovery({
          generationId: generation.data.id,
          model: generation.data.model,
        })
      : null

    return { generation, feedback, recovery }
  })

export const getGenerationPlaygroundRecovery = createServerFn({ method: 'GET' })
  .validator((input: { generationId: string; model: string }) => input)
  .handler(async ({ data }) => {
    const [{ getGenerationForUser }, { readCurrentSession }] = await Promise.all([
      import('#/lib/usage.server'),
      import('#/lib/session.server'),
    ])
    const session = await readCurrentSession()
    if (!session) return null

    const generation = await getGenerationForUser({
      generationId: data.generationId,
      userId: session.user.id,
    })
    if (!generation || generation.data.model !== data.model) return null

    const { buildGenerationPlaygroundRecovery } = await import(
      '#/lib/generation-playground-recovery'
    )
    return buildGenerationPlaygroundRecovery({
      generationId: generation.data.id,
      model: generation.data.model,
    })
  })

export const getResponseCacheAnalytics = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { getResponseCacheAnalyticsForCurrentUser } = await import(
      '#/lib/response-cache.server'
    )
    return getResponseCacheAnalyticsForCurrentUser()
  },
)

export const getUsageQuota = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { getUsageQuotaForCurrentUser } = await import('#/lib/usage.server')
    return getUsageQuotaForCurrentUser()
  },
)

export const listApiKeyUsage = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listApiKeyUsageForCurrentUser } = await import('#/lib/usage.server')
    return listApiKeyUsageForCurrentUser()
  },
)

export const listProviderHealth = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listProviderHealthForCurrentUser } = await import('#/lib/usage.server')
    return listProviderHealthForCurrentUser()
  },
)

export const listModelUsage = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listModelUsageForCurrentUser } = await import('#/lib/usage.server')
    return listModelUsageForCurrentUser()
  },
)

export const getBillingUsageAttribution = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { getBillingUsageAttributionForCurrentUser } = await import(
      '#/lib/usage.server'
    )
    return getBillingUsageAttributionForCurrentUser()
  },
)

export const getWorkspaceBillingAggregate = createServerFn({ method: 'GET' })
  .validator((input: { workspaceId: string }) => input)
  .handler(async ({ data }) => {
    const { getWorkspaceBillingAggregateForCurrentUser } = await import(
      '#/lib/usage.server'
    )
    return getWorkspaceBillingAggregateForCurrentUser(data.workspaceId)
  })

export const listRankings = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listPublicModelRankings } = await import('#/lib/usage.server')
    return listPublicModelRankings()
  },
)

export const listRankingSeries = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listPublicRankingDailySeries } = await import('#/lib/usage.server')
    return listPublicRankingDailySeries()
  },
)

export const listRankingModelWeeklySeries = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listPublicRankingModelWeeklySeries } = await import('#/lib/usage.server')
    return listPublicRankingModelWeeklySeries()
  },
)

export const listModelTrend = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listPublicModelTrend } = await import('#/lib/usage.server')
    return listPublicModelTrend()
  },
)

export const listProviderStatus = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listPublicProviderStatus } = await import('#/lib/usage.server')
    return listPublicProviderStatus()
  },
)

export const listProviderIncidents = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listPublicProviderIncidents } = await import('#/lib/usage.server')
    return listPublicProviderIncidents()
  },
)

export const listAppRankings = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listPublicAppRankings } = await import('#/lib/usage.server')
    return listPublicAppRankings()
  },
)

// Consumer /activity analytics: owner-scoped time-series + grouped rollups for a
// selectable window (24h / 7d / 30d). Aggregation lives in
// activity-analytics.server.ts; this stays a thin server-fn wrapper.
export const getActivityAnalytics = createServerFn({ method: 'GET' })
  .validator((input: { window?: '24h' | '7d' | '30d'; workspaceId?: string; provider?: string; status?: string; metric?: string } = {}) => input)
  .handler(async ({ data }) => {
    const { getActivityAnalyticsForCurrentUser, normalizeActivityProvider, normalizeActivityRollupMetric, normalizeActivityWindow } =
      await import('#/lib/activity-analytics.server')
    const { normalizeActivityStatus } = await import('#/lib/activity-status-filter.server')
    return getActivityAnalyticsForCurrentUser(
      normalizeActivityWindow(data?.window),
      data?.workspaceId,
      normalizeActivityProvider(data?.provider),
      normalizeActivityStatus(data?.status),
      normalizeActivityRollupMetric(data?.metric),
    )
  })
