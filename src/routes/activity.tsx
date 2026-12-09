import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'

import { formatTimestamp } from '#/lib/format-datetime'
import { buildDashboardGenerationEvidenceHref } from '#/lib/dashboard-first-success-evidence'
import { useI18n } from '#/lib/i18n'
import { formatUsageCost } from '#/lib/usage-cost-display'
import {
  continueToWebPage,
  wantsOpenRouterJson,
} from '#/lib/openrouter-root-negotiation'
import { getCurrentSession } from '#/lib/session'
import {
  getGenerationDetail,
  getResponseCacheAnalytics,
  listUsageEvents,
} from '#/lib/usage'
import { listWorkspaces } from '#/lib/workspaces'
import { ActivityAnalyticsPanel } from '#/components/activity/activity-analytics-panel'
import '#/components/activity/activity-analytics.css'

export const Route = createFileRoute('/activity')({
  head: () => ({
    links: [
      { href: '/activity', rel: 'canonical' },
      {
        href: '/api/v1/activity',
        rel: 'alternate',
        title: 'WheelRouter Activity API',
        type: 'application/json',
      },
      {
        href: '/v1/activity',
        rel: 'alternate',
        title: 'OpenAI-compatible Activity API alias',
        type: 'application/json',
      },
      {
        href: '/openapi.json',
        rel: 'alternate',
        title: 'WheelRouter OpenAPI JSON',
        type: 'application/json',
      },
      {
        href: '/openapi.yaml',
        rel: 'alternate',
        title: 'WheelRouter OpenAPI YAML',
        type: 'application/yaml',
      },
    ],
    meta: [
      { title: 'WheelRouter Activity' },
      {
        name: 'description',
        content:
          'Private gateway activity console for recent requests, API key attribution, tokens, cost, latency, and CSV export.',
      },
      // Activity contains tenant-specific usage. Keep it discoverable for tools
      // through API links, but keep crawlers away from authenticated state.
      { name: 'robots', content: 'noindex,nofollow' },
    ],
  }),
  // Auth guard only; data is loaded (in parallel) by the loader so the
  // navigation isn't blocked on fetches with no pending UI.
  beforeLoad: async () => {
    const session = await getCurrentSession()

    if (!session) {
      throw redirect({ to: '/login' })
    }

    return { session }
  },
  validateSearch: (search: Record<string, unknown>) => ({
    generation: readActivitySearchString(search.generation),
    provider: readActivitySearchString(search.provider),
    q: readActivitySearchString(search.q),
    status: readActivitySearchString(search.status),
    workspace: readActivitySearchString(search.workspace),
  }),
  loaderDeps: ({ search }) => ({ generation: search.generation ?? '' }),
  loader: async ({ deps }) => {
    const [
      usageEvents,
      responseCacheAnalytics,
      workspaces,
      initialGenerationDetail,
    ] = await Promise.all([
      listUsageEvents(),
      getResponseCacheAnalytics(),
      listWorkspaces(),
      deps.generation
        ? getGenerationDetail({ data: { generationId: deps.generation } })
        : Promise.resolve(null),
    ])

    return {
      initialGenerationDetail,
      responseCacheAnalytics,
      usageEvents,
      workspaces,
    }
  },
  server: {
    handlers: {
      GET: (context) =>
        handleRootActivityGet(
          context as unknown as Parameters<typeof handleRootActivityGet>[0],
        ),
    },
  },
  component: ActivityPage,
})

async function handleRootActivityGet({
  next,
  request,
}: {
  next: () => Promise<Response>
  request: Request
}) {
  if (!wantsOpenRouterJson(request)) {
    return continueToWebPage(next)
  }

  const { handleActivitySummaryRequest } = await import('#/lib/activity-api.server')

  return handleActivitySummaryRequest(request)
}

function ActivityPage() {
  const {
    initialGenerationDetail,
    responseCacheAnalytics,
    usageEvents,
    workspaces,
  } = Route.useLoaderData()
  const search = Route.useSearch()
  const { t } = useI18n()
  const initialFilters = {
    generation: search.generation ?? '',
    provider: search.provider ?? 'all',
    query: search.q ?? search.generation ?? '',
    status: search.status ?? 'all',
    workspace: search.workspace ?? 'all',
  }
  const [query, setQuery] = useState(initialFilters.query)
  const [status, setStatus] = useState(initialFilters.status)
  const [provider, setProvider] = useState(initialFilters.provider)
  const [workspace, setWorkspace] = useState(initialFilters.workspace)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [events, setEvents] = useState(usageEvents)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(usageEvents.length >= 20)
  const [total, setTotal] = useState(usageEvents.length)
  const [isLoading, setIsLoading] = useState(false)
  const [generationCopyStatus, setGenerationCopyStatus] = useState('')
  const [generationDetail, setGenerationDetail] = useState<
    Awaited<ReturnType<typeof getGenerationDetail>> | null
  >(initialGenerationDetail)
  const [generationDetailLoading, setGenerationDetailLoading] = useState(false)
  const [feedbackCategory, setFeedbackCategory] = useState('incorrect_response')
  const [feedbackComment, setFeedbackComment] = useState('')
  const [feedbackStatus, setFeedbackStatus] = useState('')
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false)
  const visibleEvents = useMemo(() => events, [events])
  const highlightedGenerationId = initialFilters.generation
  const highlightedGenerationEvent =
    highlightedGenerationId === ''
      ? null
      : visibleEvents.find((event) => event.generationId === highlightedGenerationId) ??
        null
  const providers = Array.from(new Set(usageEvents.map((event) => event.provider)))
  const cacheSummary = useMemo(
    () =>
      visibleEvents.reduce(
        (summary, event) => ({
          cacheDiscountMicroUsd:
            summary.cacheDiscountMicroUsd + event.cacheDiscountMicroUsd,
          cacheWriteTokens: summary.cacheWriteTokens + event.cacheWriteTokens,
          cachedTokens: summary.cachedTokens + event.cachedTokens,
        }),
        { cacheDiscountMicroUsd: 0, cacheWriteTokens: 0, cachedTokens: 0 },
      ),
    [visibleEvents],
  )
  // Show real persisted cache accounting when present; zero values simply mean
  // the current filtered requests did not report cache activity.
  const cacheVisibilityItems = [
    {
      field: 'native_tokens_cached',
      status: cacheSummary.cachedTokens.toLocaleString(),
      title: t('activity.cacheCachedTokens'),
    },
    {
      field: 'native_tokens_cache_write',
      status: cacheSummary.cacheWriteTokens.toLocaleString(),
      title: t('activity.cacheWriteTokens'),
    },
    {
      field: 'cache_discount_micro_usd',
      status: formatUsdFromMicro(cacheSummary.cacheDiscountMicroUsd),
      title: t('activity.cacheSavings'),
    },
    {
      field: 'response_cache_hits_30d',
      status: responseCacheAnalytics.cacheHits30d.toLocaleString(),
      title: t('activity.cacheHits'),
    },
    {
      field: 'active_response_cache_entries',
      status: responseCacheAnalytics.activeEntries.toLocaleString(),
      title: t('activity.cacheActiveEntries'),
    },
  ] as const

  useEffect(() => {
    void loadActivityPage(1, false)
  }, [from, provider, query, status, to, workspace])

  useEffect(() => {
    if (!highlightedGenerationId) {
      setGenerationDetail(null)
      return
    }

    if (generationDetail?.generation?.data.id === highlightedGenerationId) {
      return
    }

    let cancelled = false
    setGenerationDetailLoading(true)
    void getGenerationDetail({
      data: { generationId: highlightedGenerationId },
    })
      .then((detail) => {
        if (!cancelled) {
          setGenerationDetail(detail)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setGenerationDetailLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [highlightedGenerationId])

  const exportHref = useMemo(() => {
    const params = new URLSearchParams({
      provider,
      q: query,
      status,
      workspace,
    })

    if (from) {
      params.set('from', from)
    }

    if (to) {
      params.set('to', to)
    }

    return `/api/usage/export?${params.toString()}`
  }, [from, provider, query, status, to, workspace])

  async function loadActivityPage(nextPage: number, append: boolean) {
    setIsLoading(true)
    const params = new URLSearchParams({
      limit: '20',
      page: String(nextPage),
      provider,
      q: query,
      status,
      workspace,
    })
    if (from) {
      params.set('from', from)
    }

    if (to) {
      params.set('to', to)
    }
    const response = await fetch(`/api/activity/events?${params.toString()}`)

    if (response.ok) {
      const result = (await response.json()) as {
        hasMore: boolean
        page: number
        rows: typeof usageEvents
        total: number
      }
      setEvents((current) => (append ? [...current, ...result.rows] : result.rows))
      setHasMore(result.hasMore)
      setPage(result.page)
      setTotal(result.total)
    }

    setIsLoading(false)
  }

  async function copyHighlightedGenerationId() {
    if (!highlightedGenerationId) {
      return
    }

    try {
      await navigator.clipboard.writeText(highlightedGenerationId)
      setGenerationCopyStatus(t('activity.generationCopied'))
    } catch {
      setGenerationCopyStatus(t('activity.generationCopyFailed'))
    }
  }

  async function submitHighlightedGenerationFeedback() {
    if (!highlightedGenerationId || feedbackSubmitting) {
      return
    }

    setFeedbackSubmitting(true)
    setFeedbackStatus(t('activity.feedbackSubmitting'))
    try {
      const response = await fetch('/api/generation/feedback', {
        body: JSON.stringify({
          category: feedbackCategory,
          comment: feedbackComment,
          generationId: highlightedGenerationId,
        }),
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      })
      if (!response.ok) throw new Error(`Feedback failed: ${response.status}`)
      const detail = await getGenerationDetail({
        data: { generationId: highlightedGenerationId },
      })
      setGenerationDetail(detail)
      setFeedbackComment('')
      setFeedbackStatus(t('activity.feedbackSubmitted'))
    } catch {
      setFeedbackStatus(t('activity.feedbackFailed'))
    } finally {
      setFeedbackSubmitting(false)
    }
  }

  return (
    <main className="models-page">
      <section className="docs-hero">
        <p className="eyebrow">{t('activity.eyebrow')}</p>
        <h1>{t('activity.title')}</h1>
        <p className="muted">{t('activity.subtitle')}</p>
        <div className="home-actions">
          <Link className="button-link" to="/dashboard">
            {t('common.dashboard')}
          </Link>
          <a className="button-link secondary" href={exportHref}>
            {t('dashboard.exportCsv')}
          </a>
          <a className="button-link secondary" href="/api/v1/activity?limit=20&page=1">
            Activity API
          </a>
          <a className="button-link secondary" href="/openapi.json">
            OpenAPI JSON
          </a>
        </div>
      </section>

      <ActivityAnalyticsPanel
        provider={provider === 'all' ? undefined : provider}
        status={status === 'all' ? undefined : status}
        workspaceId={workspace === 'all' ? undefined : workspace}
      />

      <section className="catalog-toolbar" aria-label="Activity filters">
        <label>
          {t('activity.search')}
          <input
            onInput={(event) => setQuery(event.currentTarget.value)}
            placeholder="model, provider, key..."
            type="search"
            value={query}
          />
        </label>

        <label>
          {t('rankings.filterProvider')}
          <select
            onChange={(event) => setProvider(event.target.value)}
            value={provider}
          >
            <option value="all">{t('rankings.allProviders')}</option>
            {providers.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <label>
          {t('activity.status')}
          <select onChange={(event) => setStatus(event.target.value)} value={status}>
            <option value="all">{t('activity.allStatuses')}</option>
            <option value="success">{t('activity.success')}</option>
            <option value="error">{t('activity.error')}</option>
            <option value="guardrail">{t('activity.guardrail')}</option>
          </select>
        </label>

        <label>
          {t('activity.workspace')}
          <select
            onChange={(event) => setWorkspace(event.target.value)}
            value={workspace}
          >
            <option value="all">{t('activity.allWorkspaces')}</option>
            {workspaces.data.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          {t('activity.from')}
          <input
            onChange={(event) => setFrom(event.currentTarget.value)}
            type="date"
            value={from}
          />
        </label>

        <label>
          {t('activity.to')}
          <input
            onChange={(event) => setTo(event.currentTarget.value)}
            type="date"
            value={to}
          />
        </label>

        <form
          action="/activity"
          className="activity-generation-feedback-lookup"
          method="get"
        >
          <label>
            {t('activity.feedbackLookup')}
            <input
              autoComplete="off"
              defaultValue={highlightedGenerationId}
              maxLength={200}
              name="generation"
              placeholder={t('activity.feedbackLookupPlaceholder')}
              required
              spellCheck={false}
              type="text"
            />
          </label>
          <button className="button-link secondary" type="submit">
            {t('activity.feedbackLookupSubmit')}
          </button>
        </form>
      </section>

      <section className="activity-observability-panel">
        <div>
          <p className="eyebrow">{t('activity.cacheEyebrow')}</p>
          <h2>{t('activity.cacheTitle')}</h2>
          <p className="muted">{t('activity.cacheBody')}</p>
        </div>
        <div className="activity-observability-grid">
          {cacheVisibilityItems.map((item) => (
            <article className="activity-observability-card" key={item.field}>
              <p>{item.title}</p>
              <code>{item.field}</code>
              <span>{item.status}</span>
            </article>
          ))}
        </div>
      </section>

      <section className="catalog-list">
        <p className="muted">
          {t('activity.showing')} {visibleEvents.length} / {total}
        </p>
        {highlightedGenerationId ? (
          <div
            className={
              highlightedGenerationEvent
                ? 'activity-generation-focus found'
                : 'activity-generation-focus'
            }
            data-activity-generation-focus={
              highlightedGenerationEvent ? 'found' : 'pending'
            }
          >
            <div>
              <span>{t('activity.generationFocus')}</span>
              <strong>{highlightedGenerationId}</strong>
              <p>
                {highlightedGenerationEvent
                  ? t('activity.generationFocusFound')
                  : t('activity.generationFocusPending')}
              </p>
            </div>
            <div className="generation-focus-actions">
              <button
                className="button-link secondary"
                onClick={() => void copyHighlightedGenerationId()}
                type="button"
              >
                {t('activity.copyGeneration')}
              </button>
              <a
                className="button-link secondary"
                href={`/billing?generation=${encodeURIComponent(
                  highlightedGenerationId,
                )}#ledger`}
              >
                {t('activity.openBillingEvidence')}
              </a>
              {generationDetail?.recovery ? (
                <a
                  className="button-link secondary"
                  data-activity-generation-playground-recovery="server-fact"
                  href={generationDetail.recovery.href}
                >
                  {t('activity.retryInPlayground')}
                </a>
              ) : null}
              <a
                className="button-link secondary"
                href={buildDashboardGenerationEvidenceHref(highlightedGenerationId)}
              >
                {t('activity.openGeneration')}
              </a>
              {generationCopyStatus ? (
                <p className="generation-focus-copy-status" role="status">
                  {generationCopyStatus}
                </p>
              ) : null}
            </div>
            <div className="activity-generation-detail">
              <h3>{t('activity.generationDetail')}</h3>
              {generationDetailLoading ? (
                <p className="muted">{t('activity.generationDetailLoading')}</p>
              ) : generationDetail?.generation ? (
                <>
                  <dl>
                    <div>
                      <dt>{t('activity.status')}</dt>
                      <dd>{generationDetail.generation.data.status}</dd>
                    </div>
                    <div>
                      <dt>{t('rankings.cost')}</dt>
                      <dd>
                        {formatUsageCost(
                          generationDetail.generation.data.total_cost_micro_usd, formatUsdFromMicro, t,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>{t('rankings.tokens')}</dt>
                      <dd>
                        {generationDetail.generation.data.tokens_total.toLocaleString()}
                      </dd>
                    </div>
                    <div>
                      <dt>{t('rankings.avgLatency')}</dt>
                      <dd>
                        {(generationDetail.generation.data.latency_ms ?? 0) > 0
                          ? `${generationDetail.generation.data.latency_ms}ms`
                          : t('activity.latencyUnavailable')}
                      </dd>
                    </div>
                  </dl>
                  <div className="activity-route-attempts">
                    <h4>{t('activity.routeAttempts')}</h4>
                    {generationDetail.generation.data.route_attempts.length > 0 ? (
                      <ol role="list">
                        {generationDetail.generation.data.route_attempts.map(
                          (attempt, index) => (
                            <li key={`${attempt.provider}-${attempt.model}-${index}`}>
                              <strong>{attempt.provider}</strong>
                              <code>{attempt.model}</code>
                              <span>HTTP {attempt.status}</span>
                              <span>{attempt.reason}</span>
                              {attempt.isByok !== undefined ||
                              attempt.errorType ||
                              attempt.latencyMs !== undefined ||
                              attempt.providerAttempts !== undefined ||
                              attempt.providerCode ||
                              attempt.retryAfterSeconds !== undefined ||
                              attempt.routedServiceTier ||
                              attempt.upstreamId ? (
                                <div className="activity-route-attempt-diagnostics">
                                  {attempt.isByok !== undefined ? (
                                    <span>
                                      {t('activity.routeAttemptByok')}:{' '}
                                      {String(attempt.isByok)}
                                    </span>
                                  ) : null}
                                  {attempt.latencyMs !== undefined ? (
                                    <span>
                                      {t('activity.routeAttemptLatency')}:{' '}
                                      {attempt.latencyMs}ms
                                    </span>
                                  ) : null}
                                  {attempt.providerAttempts !== undefined ? (
                                    <span>
                                      {t('activity.routeAttemptProviderAttempts')}:{' '}
                                      {attempt.providerAttempts}
                                    </span>
                                  ) : null}
                                  {attempt.errorType ? (
                                    <span>
                                      {t('activity.routeAttemptErrorType')}:{' '}
                                      <code>{attempt.errorType}</code>
                                    </span>
                                  ) : null}
                                  {attempt.providerCode ? (
                                    <span>
                                      {t('activity.routeAttemptProviderCode')}:{' '}
                                      <code>{attempt.providerCode}</code>
                                    </span>
                                  ) : null}
                                  {attempt.retryAfterSeconds !== undefined ? (
                                    <span>
                                      {t('activity.routeAttemptRetryAfter')}:{' '}
                                      {attempt.retryAfterSeconds}s
                                    </span>
                                  ) : null}
                                  {attempt.routedServiceTier ? (
                                    <span>
                                      {t('activity.routeAttemptServiceTier')}:{' '}
                                      {attempt.routedServiceTier}
                                    </span>
                                  ) : null}
                                  {attempt.upstreamId ? (
                                    <span>
                                      {t('activity.routeAttemptUpstreamId')}:{' '}
                                      <code>{attempt.upstreamId}</code>
                                    </span>
                                  ) : null}
                                </div>
                              ) : null}
                            </li>
                          ),
                        )}
                      </ol>
                    ) : (
                      <p className="muted">{t('activity.routeAttemptsEmpty')}</p>
                    )}
                  </div>
                  <details className="activity-generation-raw-metadata">
                    <summary>{t('activity.rawMetadata')}</summary>
                    <pre>
                      {JSON.stringify(generationDetail.generation.data, null, 2)}
                    </pre>
                  </details>
                  <form
                    className="activity-generation-feedback"
                    id="generation-feedback"
                    onSubmit={(event) => {
                      event.preventDefault()
                      void submitHighlightedGenerationFeedback()
                    }}
                  >
                    <h4>{t('activity.feedbackTitle')}</h4>
                    <p className="muted">
                      {t('activity.feedbackCount')}: {generationDetail.feedback.length}
                    </p>
                    {generationDetail.feedback.length > 0 ? (
                      <ol className="activity-generation-feedback-history">
                        {generationDetail.feedback.map((feedback) => (
                          <li key={feedback.id}>
                            <div>
                              <strong>{feedback.category}</strong>
                              <time dateTime={feedback.createdAt.toISOString()}>
                                {formatTimestamp(feedback.createdAt)}
                              </time>
                            </div>
                            {feedback.comment ? <p>{feedback.comment}</p> : null}
                          </li>
                        ))}
                      </ol>
                    ) : null}
                    <label>
                      {t('activity.feedbackCategory')}
                      <select
                        onChange={(event) =>
                          setFeedbackCategory(event.currentTarget.value)
                        }
                        value={feedbackCategory}
                      >
                        {generationFeedbackCategories.map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {t('activity.feedbackComment')}
                      <textarea
                        maxLength={1000}
                        onChange={(event) =>
                          setFeedbackComment(event.currentTarget.value)
                        }
                        value={feedbackComment}
                      />
                    </label>
                    <button
                      className="button-link secondary"
                      disabled={feedbackSubmitting}
                      type="submit"
                    >
                      {t('activity.feedbackSubmit')}
                    </button>
                    {feedbackStatus ? <p role="status">{feedbackStatus}</p> : null}
                  </form>
                </>
              ) : (
                <p className="muted">{t('activity.generationDetailNotFound')}</p>
              )}
            </div>
          </div>
        ) : null}
        {visibleEvents.length === 0 ? (
          <div className="empty-ranking">
            <h2>{t('activity.empty')}</h2>
          </div>
        ) : (
          visibleEvents.map((event) => (
            <article
              className={
                event.generationId === highlightedGenerationId
                  ? 'catalog-row ranking-row activity-highlight-target'
                  : 'catalog-row ranking-row'
              }
              data-activity-generation-row={
                event.generationId === highlightedGenerationId ? 'highlighted' : undefined
              }
              key={event.id}
            >
              <div>
                <p className="eyebrow">
                  {event.provider} · HTTP {event.statusCode}
                </p>
                <h2>{event.model}</h2>
                <code>{event.generationId}</code>
                <code>{event.apiKeyName ?? 'Unknown key'}</code>
                {event.appTitle || event.appUrl ? (
                  <p className="muted">
                    {t('activity.app')}: {event.appTitle ?? event.appUrl}
                  </p>
                ) : null}
                {event.workspaceName || event.workspaceSlug ? (
                  <p className="muted">
                    {t('activity.workspace')}: {event.workspaceName ?? event.workspaceSlug}
                  </p>
                ) : null}
                {event.errorMessage ? (
                  <p className="muted">
                    {t('activity.errorReason')}: <code>{event.errorMessage}</code>
                  </p>
                ) : null}
                <div className="activity-generation-row-actions">
                  <a
                    className="button-link secondary"
                    href={`/activity?generation=${encodeURIComponent(
                      event.generationId,
                    )}&q=${encodeURIComponent(event.generationId)}`}
                  >
                    {t('activity.openGeneration')}
                  </a>
                  <a
                    className="button-link secondary"
                    href={`/activity?generation=${encodeURIComponent(
                      event.generationId,
                    )}&q=${encodeURIComponent(
                      event.generationId,
                    )}#generation-feedback`}
                  >
                    {t('activity.feedbackTitle')}
                  </a>
                </div>
              </div>

              <dl>
                <div>
                  <dt>{t('rankings.tokens')}</dt>
                  <dd>{event.totalTokens.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>{t('rankings.cost')}</dt>
                  <dd>{formatUsageCost(event.costMicroUsd, formatUsdFromMicro, t)}</dd>
                </div>
                <div>
                  <dt>{t('rankings.avgLatency')}</dt>
                  <dd>
                    {(event.latencyMs ?? 0) > 0
                      ? `${event.latencyMs}ms`
                      : t('activity.latencyUnavailable')}
                  </dd>
                </div>
                <div>
                  <dt>{t('rankings.lastUsed')}</dt>
                  <dd>{formatTimestamp(event.createdAt)}</dd>
                </div>
              </dl>
            </article>
          ))
        )}
        {hasMore ? (
          <button
            className="button-link secondary export-link"
            disabled={isLoading}
            onClick={() => loadActivityPage(page + 1, true)}
            type="button"
          >
            {isLoading ? '...' : t('activity.loadMore')}
          </button>
        ) : null}
      </section>
    </main>
  )
}

const generationFeedbackCategories = [
  'latency',
  'incoherence',
  'incorrect_response',
  'formatting',
  'billing',
  'api_error',
  'other',
] as const

function readActivitySearchString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function formatUsdFromMicro(microUsd: number) {
  return `$${(microUsd / 1_000_000).toFixed(4)}`
}
