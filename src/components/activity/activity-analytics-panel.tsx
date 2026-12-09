/**
 * Session/workspace-scoped Activity: overview, trends, exploration, enforcement.
 * Money stays integer micro-USD on the wire; unknown costs are never zeroed.
 * Data scopes are matched before rendering so workspace/filter changes cannot
 * show stale metrics as the new scope. Optional callbacks persist tab/period
 * selection in the dashboard URL without moving out of the workspace shell.
 */

import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react'

import { Globe2, ListFilter, Radio, ShieldCheck, X } from 'lucide-react'

import { useI18n } from '#/lib/i18n'
import { formatKnownCostSubtotal } from '#/lib/usage-cost-display'
import { getActivityAnalytics } from '#/lib/usage'
import {
  BarChart,
  ChartLegend,
  LineChart,
  StackedAreaChart,
  StackedBarChart,
  type ChartSeries,
} from '#/components/activity/activity-charts'
import {
  ActivityBreakdownTable,
  type BreakdownRow,
} from '#/components/activity/activity-breakdown-table'
import {
  ActivityRollupBars,
  type ActivityRollupMetric,
} from '#/components/activity/activity-rollup-bars'

// Stacked-chart series colors. Orange accent mirrors the brand palette;
// amber marks BYOK and a neutral gray marks the uncached/secondary segment.
const COLOR_PRIMARY = 'var(--brand-action)'
const COLOR_SECONDARY = 'var(--brand-border)'
const COLOR_BYOK = '#f4a13c'
const COLOR_NEUTRAL = '#d8dae5'

type ActivityWindow = '24h' | '7d' | '30d'
type ActivityView = 'overview' | 'trends' | 'explore' | 'guardrails'
const analyticsViews: ReadonlyArray<ActivityView> = ['overview', 'trends', 'explore', 'guardrails']

export function readActivityView(value: unknown): ActivityView {
  return analyticsViews.find(view => view === value) ?? 'overview'
}

export function readActivityWindow(value: unknown): ActivityWindow {
  return WINDOWS.find(window => window === value) ?? '30d'
}

// Local mirror of B4's ActivityAnalytics return shape (the server module is
// server-only, so we restate the wire shape here rather than import its types).
type ActivityAnalytics = {
  window: ActivityWindow
  rollupMetric: ActivityRollupMetric
  bucketUnit: 'hour' | 'day'
  rangeStart: string
  totals: {
    requests: number
    totalTokens: number
    costMicroUsd: number
    unknownCostRequests: number
    unknownByokCostRequests: number
    unknownSpendCostRequests: number
    avgLatencyMs: number | null
    promptTokens: number
    completionTokens: number
    cachedTokens: number
    spendMicroUsd: number
    byokMicroUsd: number
    cacheHitRate: number
  }
  timeSeries: ReadonlyArray<{
    bucketStart: string
    requests: number
    totalTokens: number
    costMicroUsd: number
    unknownCostRequests: number
    unknownByokCostRequests: number
    unknownSpendCostRequests: number
    avgLatencyMs: number | null
    p50LatencyMs: number | null
    promptTokens: number
    completionTokens: number
    cachedTokens: number
    spendMicroUsd: number
    byokMicroUsd: number
  }>
  byModel: ReadonlyArray<BreakdownRow>
  byProvider: ReadonlyArray<BreakdownRow>
  byKey: ReadonlyArray<BreakdownRow>
  byApp: ReadonlyArray<BreakdownRow>
}

const WINDOWS: ReadonlyArray<ActivityWindow> = ['24h', '7d', '30d']

function formatUsdFromMicro(microUsd: number): string {
  return microUsd === 0 ? '$0.00' : `$${(microUsd / 1_000_000).toFixed(4)}`
}

function formatPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`
}

type ActivityPanelProps = {
  provider?: string
  status?: string
  workspaceId?: string
  showPageHeader?: boolean
  initialView?: unknown
  initialWindow?: unknown
  onScopeChange?: (scope: { activity_view?: ActivityView; activity_window?: ActivityWindow }) => void
}

export function ActivityAnalyticsPanel({ provider, status, workspaceId, showPageHeader = false, initialView, initialWindow, onScopeChange }: ActivityPanelProps = {}) {
  const { t, locale } = useI18n()
  const [view, setView] = useState<ActivityView>(() => readActivityView(initialView))
  const [window, setWindow] = useState<ActivityWindow>(() => readActivityWindow(initialWindow))
  const [bannerDismissed, setBannerDismissed] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [providerFilter, setProviderFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [timezone, setTimezone] = useState('local')
  useEffect(() => { setView(readActivityView(initialView)) }, [initialView])
  useEffect(() => { setWindow(readActivityWindow(initialWindow)) }, [initialWindow])
  function selectView(next: ActivityView) {
    setView(next)
    onScopeChange?.({ activity_view: next })
  }
  function selectWindow(next: ActivityWindow) {
    setWindow(next)
    onScopeChange?.({ activity_window: next })
  }
  const dashboardHref = (section: string) => `/dashboard?${new URLSearchParams({
    ...(locale ? { locale } : {}),
    ...(workspaceId ? { workspace_id: workspaceId } : {}),
  })}#${section}`
  const [rollupMetric, setRollupMetric] = useState<ActivityRollupMetric>('requests')
  const [retryCount, setRetryCount] = useState(0)
  const [data, setData] = useState<ActivityAnalytics | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [dataScope, setDataScope] = useState('')
  const normalizedProvider = (provider ?? providerFilter).trim()
  const scopedProvider = normalizedProvider && normalizedProvider !== 'all'
    ? normalizedProvider
    : undefined
  const selectedStatus = status ?? statusFilter
  const scopedStatus = view === 'guardrails' ? 'guardrail'
    : selectedStatus === 'success' || selectedStatus === 'error' || selectedStatus === 'guardrail'
      ? selectedStatus : undefined

  const scope = JSON.stringify([rollupMetric, scopedProvider, scopedStatus, window, workspaceId])

  useEffect(() => {
    let cancelled = false
    setState('loading')

    void getActivityAnalytics({
      data: {
        window,
        metric: rollupMetric,
        workspaceId,
        ...(scopedProvider ? { provider: scopedProvider } : {}),
        ...(scopedStatus ? { status: scopedStatus } : {}),
      },
    })
      .then((result) => {
        if (cancelled) {
          return
        }
        setData(result as ActivityAnalytics)
        setDataScope(scope)
        setState('ready')
      })
      .catch(() => {
        if (!cancelled) {
          setState('error')
        }
      })

    return () => {
      cancelled = true
    }
  }, [retryCount, rollupMetric, scopedProvider, scopedStatus, window, workspaceId, scope])

  const windowSelector = (
    <select aria-label={t('activity.periodLabel')} className="activity-range-select"
      title={data ? `${t('activityHome.rangeLabel')}: ${new Date(data.rangeStart).toLocaleString(locale, timezone === 'UTC' ? { timeZone: 'UTC' } : {})}` : undefined}
      value={window} onChange={event => selectWindow(readActivityWindow(event.target.value))}>
      {WINDOWS.map(option => <option key={option} value={option}>{t(`activityHome.range.${option}`)}</option>)}
    </select>
  )

  function handleViewKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    currentView: (typeof analyticsViews)[number],
  ) {
    const currentIndex = analyticsViews.indexOf(currentView)
    const nextIndex =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? analyticsViews.length - 1
          : event.key === 'ArrowRight'
            ? (currentIndex + 1) % analyticsViews.length
            : event.key === 'ArrowLeft'
              ? (currentIndex - 1 + analyticsViews.length) % analyticsViews.length
              : null

    if (nextIndex === null) {
      return
    }

    event.preventDefault()
    const nextView = analyticsViews[nextIndex]
    selectView(nextView)
    document.getElementById(`activity-tab-${nextView}`)?.focus()
  }

  return (
    <section className="activity-analytics" aria-label={t('activity.analyticsTitle')}>
      {showPageHeader && <header className="activity-page-heading">
        <div><h1 className="dashboard-page-title">{t('dashboard.activity')}</h1>
          <p className="dashboard-page-subtitle">{t('activityHome.subtitle')}</p></div>
        <div className="activity-page-controls">
          <label className="activity-timezone"><Globe2 size={14} aria-hidden="true" />
            <select aria-label={t('activityHome.timezone')} value={timezone} onChange={event => setTimezone(event.target.value)}>
              <option value="local">{`GMT${new Date().getTimezoneOffset() <= 0 ? '+' : '-'}${Math.abs(new Date().getTimezoneOffset() / 60)}`}</option>
              <option value="UTC">UTC</option>
            </select>
          </label>
          <button type="button" data-slot="activity-filter" className="activity-filter-toggle" aria-label={t('activityHome.filters')} aria-expanded={filtersOpen} aria-controls="activity-filters" onClick={() => setFiltersOpen(open => !open)}><ListFilter size={17} /></button>
          {windowSelector}
        </div>
      </header>}
      {filtersOpen && <div id="activity-filters" className="activity-filter-fields">
        <label>{t('activity.colProvider')}<input disabled={provider !== undefined} value={provider ?? providerFilter} placeholder={t('activityHome.allProviders')} onChange={event => setProviderFilter(event.target.value)} /></label>
        <label>{t('activityHome.status')}<select disabled={status !== undefined || view === 'guardrails'} value={view === 'guardrails' ? 'guardrail' : (status ?? statusFilter)} onChange={event => setStatusFilter(event.target.value)}>
          <option value="">{t('activityHome.allStatuses')}</option><option value="success">{t('activity.statusSuccess')}</option><option value="error">{t('activity.statusError')}</option><option value="guardrail">{t('activityHome.guardrails')}</option>
        </select></label>
        <button data-slot="activity-filter-clear" type="button" onClick={() => { setProviderFilter(''); setStatusFilter('') }}>{t('activityHome.clearFilters')}</button>
      </div>}
      {showPageHeader && !bannerDismissed && <aside className="activity-connect-banner">
        <Radio size={25} aria-hidden="true" />
        <div><strong>{t('activityHome.connectTitle')}</strong><p>{t('activityHome.connectBody')}</p></div>
        <a href={dashboardHref('observability')}>{t('activityHome.connectAction')}</a>
        <button data-slot="activity-banner-dismiss" aria-label={t('activityHome.dismiss')} type="button" onClick={() => setBannerDismissed(true)}><X size={16} /></button>
      </aside>}
      <header className="activity-analytics-header">
        <div className="account-activity-tabs" role="tablist" aria-label={t('activity.analyticsTitle')}>
          {analyticsViews.map(tab => (
            <button aria-controls={`activity-panel-${tab}`} aria-selected={view === tab}
              data-slot="activity-tab" id={`activity-tab-${tab}`} key={tab}
              onClick={() => selectView(tab)} onKeyDown={event => handleViewKeyDown(event, tab)}
              role="tab" tabIndex={view === tab ? 0 : -1} type="button">
              {t(tab === 'guardrails' ? 'activityHome.guardrails' : `accountParity.${tab}`)}
            </button>
          ))}
        </div>
        {!showPageHeader && windowSelector}
      </header>

      {state === 'loading' || (state === 'ready' && dataScope !== scope) ? (
        <div className="activity-analytics-status">{t('activity.analyticsLoading')}</div>
      ) : state === 'error' ? (
        <div className="activity-analytics-status" data-tone="error" role="alert">
          <span>{t('activity.analyticsError')}</span>
          <button onClick={() => setRetryCount((count) => count + 1)} type="button">
            {t('common.retry')}
          </button>
        </div>
      ) : data === null ? null : (
        <>
          <div aria-labelledby="activity-tab-overview" hidden={view !== 'overview'} id="activity-panel-overview" role="tabpanel">
            <div className="activity-metric-grid">
              <MetricCard label={t('activityHome.totalSpend')} value={formatKnownCostSubtotal(data.totals.costMicroUsd, data.totals.unknownCostRequests, formatUsdFromMicro, t)} points={data.timeSeries.map(point => point.costMicroUsd)} onExplore={() => selectView('explore')} />
              <MetricCard label={t('activity.metricRequests')} value={data.totals.requests.toLocaleString()} points={data.timeSeries.map(point => point.requests)} onExplore={() => selectView('explore')} />
              <MetricCard label={t('activity.metricTokens')} value={data.totals.totalTokens.toLocaleString()} points={data.timeSeries.map(point => point.totalTokens)} onExplore={() => selectView('explore')} />
              <MetricCard label={t('activity.metricCacheHitRate')} value={data.totals.promptTokens > 0 ? formatPercent(data.totals.cacheHitRate) : '—'} onExplore={() => selectView('explore')} />
              <MetricCard label={t('activityHome.blendedCost')} value={data.totals.totalTokens > 0 && data.totals.unknownCostRequests === 0 ? formatUsdFromMicro(data.totals.costMicroUsd / data.totals.totalTokens * 1_000_000) : '—'} onExplore={() => selectView('explore')} />
            </div>
            <div className="activity-top-grid">
              <RankingCard title={t('activityHome.topKeys')} rows={data.byKey} onExplore={() => selectView('explore')} />
              <RankingCard title={t('activityHome.topApps')} rows={data.byApp} onExplore={() => selectView('explore')} />
            </div>
            <RankingCard title={t('activityHome.usageByModel')} rows={data.byModel} onExplore={() => selectView('explore')} />

            {data.totals.unknownCostRequests > 0 ? <p className="muted">{t('activity.knownCostCharts')}</p> : null}
            <div className="activity-chart-grid">
              <ChartCard
                title={t('activity.chartRequestsTitle')}
                total={data.totals.requests.toLocaleString()}
              >
                <BarChart
                  label={t('activity.chartRequestsTitle')}
                  points={data.timeSeries.map((point) => point.requests)}
                />
              </ChartCard>
              <ChartCard
                title={t('activity.chartTokensTitle')}
                total={data.totals.totalTokens.toLocaleString()}
              >
                <BarChart
                  label={t('activity.chartTokensTitle')}
                  points={data.timeSeries.map((point) => point.totalTokens)}
                />
              </ChartCard>
              <ChartCard
                title={t('activity.chartCostTitle')}
                total={formatKnownCostSubtotal(data.totals.costMicroUsd, data.totals.unknownCostRequests, formatUsdFromMicro, t)}
              >
                <LineChart
                  label={t('activity.chartCostTitle')}
                  points={data.timeSeries.map((point) => point.costMicroUsd)}
                />
              </ChartCard>
              <ChartCard
                title={t('activity.chartLatencyTitle')}
                total={
                  data.totals.avgLatencyMs === null
                    ? t('activity.latencyUnavailable')
                    : `${Math.round(data.totals.avgLatencyMs).toLocaleString()}ms`
                }
              >
                <LineChart
                  label={t('activity.chartLatencyTitle')}
                  points={data.timeSeries.flatMap((point) =>
                    point.avgLatencyMs === null ? [] : [point.avgLatencyMs],
                  )}
                />
              </ChartCard>
            </div>
          </div>

          <div aria-labelledby="activity-tab-guardrails" hidden={view !== 'guardrails'} id="activity-panel-guardrails" role="tabpanel">
            <div className="activity-guardrail-setup">
              <ShieldCheck aria-hidden="true" size={28} />
              <h2>{t(data.totals.requests > 0 ? 'activityHome.enforcement' : 'activityHome.guardrailTitle')}</h2><p>{t('activityHome.guardrailBody')}</p>
              <a href={dashboardHref('guardrails')}>{t('activityHome.configure')}</a>
            </div>
            {view === 'guardrails' && data.totals.requests > 0 && <ActivityBreakdownTable
              title={t('activityHome.enforcement')} keyHeader={t('activity.colModel')}
              rows={data.byModel} formatUsd={formatUsdFromMicro} />}
          </div>

          <div aria-labelledby="activity-tab-trends" className="activity-chart-grid" hidden={view !== 'trends'} id="activity-panel-trends" role="tabpanel">
            <ChartCard
              title={t('activity.chartUsageTypeTitle')}
              total={formatKnownCostSubtotal(data.totals.costMicroUsd, data.totals.unknownCostRequests, formatUsdFromMicro, t)}
            >
              <StackedAreaChart
                label={t('activity.chartUsageTypeTitle')}
                series={[
                  {
                    label: t('activity.seriesSpend'),
                    color: COLOR_PRIMARY,
                    points: data.timeSeries.map((point) => point.spendMicroUsd),
                  },
                  {
                    label: t('activity.seriesByok'),
                    color: COLOR_BYOK,
                    points: data.timeSeries.map((point) => point.byokMicroUsd),
                  },
                ] satisfies ChartSeries[]}
              />
              <ChartLegend
                items={[
                  { label: t('activity.seriesSpend'), color: COLOR_PRIMARY },
                  { label: t('activity.seriesByok'), color: COLOR_BYOK },
                ]}
              />
            </ChartCard>
            <ChartCard
              title={t('activity.chartTokenBreakdownTitle')}
              total={data.totals.totalTokens.toLocaleString()}
            >
              <StackedBarChart
                label={t('activity.chartTokenBreakdownTitle')}
                series={[
                  {
                    label: t('activity.seriesPrompt'),
                    color: COLOR_PRIMARY,
                    points: data.timeSeries.map((point) => point.promptTokens),
                  },
                  {
                    label: t('activity.seriesCompletion'),
                    color: COLOR_SECONDARY,
                    points: data.timeSeries.map((point) => point.completionTokens),
                  },
                ] satisfies ChartSeries[]}
              />
              <ChartLegend
                items={[
                  { label: t('activity.seriesPrompt'), color: COLOR_PRIMARY },
                  { label: t('activity.seriesCompletion'), color: COLOR_SECONDARY },
                ]}
              />
            </ChartCard>
            <ChartCard
              title={t('activity.chartCachingTitle')}
              total={formatPercent(data.totals.cacheHitRate)}
            >
              <StackedBarChart
                label={t('activity.chartCachingTitle')}
                series={[
                  {
                    label: t('activity.seriesCached'),
                    color: COLOR_PRIMARY,
                    points: data.timeSeries.map((point) => point.cachedTokens),
                  },
                  {
                    label: t('activity.seriesUncached'),
                    color: COLOR_NEUTRAL,
                    points: data.timeSeries.map((point) =>
                      Math.max(0, point.promptTokens - point.cachedTokens),
                    ),
                  },
                ] satisfies ChartSeries[]}
              />
              <ChartLegend
                items={[
                  { label: t('activity.seriesCached'), color: COLOR_PRIMARY },
                  { label: t('activity.seriesUncached'), color: COLOR_NEUTRAL },
                ]}
              />
            </ChartCard>
          </div>

          <div aria-labelledby="activity-tab-explore" className="activity-breakdown-grid" hidden={view !== 'explore'} id="activity-panel-explore" role="tabpanel">
            <ActivityRollupBars
              byApp={data.byApp}
              byKey={data.byKey}
              byModel={data.byModel}
              byProvider={data.byProvider}
              metric={rollupMetric}
              onMetricChange={setRollupMetric}
            />
            <ActivityBreakdownTable
              formatUsd={formatUsdFromMicro}
              keyHeader={t('activity.colModel')}
              rows={data.byModel}
              title={t('activity.breakdownByModel')}
            />
            <ActivityBreakdownTable
              formatUsd={formatUsdFromMicro}
              keyHeader={t('activity.colProvider')}
              rows={data.byProvider}
              title={t('activity.breakdownByProvider')}
            />
            <ActivityBreakdownTable
              formatUsd={formatUsdFromMicro}
              keyHeader={t('activity.colKey')}
              rows={data.byKey}
              title={t('activity.breakdownByKey')}
            />
            <ActivityBreakdownTable
              formatUsd={formatUsdFromMicro}
              keyHeader={t('activity.colApp')}
              rows={data.byApp}
              title={t('activity.breakdownByApp')}
            />
          </div>
        </>
      )}
    </section>
  )
}

function MetricCard({ label, value, points = [], onExplore }: { label: string; value: string; points?: ReadonlyArray<number>; onExplore: () => void }) {
  const { t } = useI18n()
  return <button type="button" data-slot="activity-metric" className="activity-metric-card" onClick={onExplore}>
    <span className="activity-metric-label">{label}</span>
    <span className="activity-metric-line"><span className="activity-metric-value">{value}</span>
      {points.length > 0 && <svg aria-hidden="true" viewBox="0 0 80 24" className="activity-metric-sparkline"><polyline fill="none" stroke="currentColor" strokeWidth="1.5" points={points.map((point, index) => `${index / Math.max(1, points.length - 1) * 80},${22 - point / Math.max(1, ...points) * 20}`).join(' ')} /></svg>}
    </span>
    <span className="activity-metric-prior">{t('activityHome.noComparison')}</span>
  </button>
}

function RankingCard({ title, rows, onExplore }: { title: string; rows: ReadonlyArray<BreakdownRow>; onExplore: () => void }) {
  const { t } = useI18n()
  const ranked = [...rows].sort((a, b) => b.tokens - a.tokens).slice(0, 5)
  const maximum = Math.max(1, ...ranked.map(row => row.tokens))
  return <article className="activity-ranking-card">
    <header><h3>{title}</h3><button data-slot="activity-explore" type="button" onClick={onExplore}>{t('accountParity.explore')} ›</button></header>
    {ranked.length === 0 ? <div className="activity-ranking-empty">{t('activityHome.emptyWindow')}</div> :
      <ul>{ranked.map(row => <li key={row.label}><div><span>{row.label}</span><strong>{row.tokens.toLocaleString()} {t('activity.colTokens')}</strong></div>
        <meter min={0} max={maximum} value={row.tokens} aria-label={row.label} />
      </li>)}</ul>}
  </article>
}

function ChartCard({
  children,
  title,
  total,
}: {
  children: ReactNode
  title: string
  total: string
}) {
  return (
    <article className="activity-chart-card">
      <div className="activity-chart-title">
        <span>{title}</span>
        <span className="activity-chart-total">{total}</span>
      </div>
      {children}
    </article>
  )
}
