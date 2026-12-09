import { useI18n } from '#/lib/i18n'
import { formatKnownCostSubtotal } from '#/lib/usage-cost-display'

import './activity-rollup-bars.css'

type ActivityRollupBarRow = {
  label: string
  requests: number
  tokens: number
  costMicroUsd: number
  unknownCostRequests: number
  avgLatencyMs: number | null
}

export type ActivityRollupMetric = 'requests' | 'tokens' | 'cost' | 'latency'

type ActivityRollupBarsProps = {
  byKey: ReadonlyArray<ActivityRollupBarRow>
  byApp: ReadonlyArray<ActivityRollupBarRow>
  byModel: ReadonlyArray<ActivityRollupBarRow>
  byProvider: ReadonlyArray<ActivityRollupBarRow>
  metric: ActivityRollupMetric
  onMetricChange: (metric: ActivityRollupMetric) => void
}

const MAX_VISIBLE_ROWS = 8

export function ActivityRollupBars({
  byApp,
  byKey,
  byModel,
  byProvider,
  metric,
  onMetricChange,
}: ActivityRollupBarsProps) {
  const { t } = useI18n()
  const groups = [
    { id: 'model', rows: byModel, title: t('activity.breakdownByModel') },
    { id: 'provider', rows: byProvider, title: t('activity.breakdownByProvider') },
    { id: 'key', rows: byKey, title: t('activity.breakdownByKey') },
    { id: 'app', rows: byApp, title: t('activity.breakdownByApp') },
  ]

  if (groups.every((group) => group.rows.length === 0)) {
    return null
  }

  return (
    <div className="activity-rollup-bars" data-activity-rollup-bars="true">
      <div
        aria-label={t('activity.rollupMetric')}
        className="activity-rollup-metric"
        role="group"
      >
        {(['requests', 'tokens', 'cost', 'latency'] as const).map((option) => (
          <button
            aria-pressed={metric === option}
            key={option}
            onClick={() => onMetricChange(option)}
            type="button"
          >
            {t(metricLabelKey(option))}
          </button>
        ))}
      </div>
      {groups.map((group) => (
        <RollupBarGroup
          id={group.id}
          key={group.id}
          metric={metric}
          metricLabel={t(metricLabelKey(metric))}
          rows={group.rows}
          title={group.title}
        />
      ))}
    </div>
  )
}

function RollupBarGroup({
  id,
  metric,
  metricLabel,
  rows,
  title,
}: {
  id: string
  metric: ActivityRollupMetric
  metricLabel: string
  rows: ReadonlyArray<ActivityRollupBarRow>
  title: string
}) {
  const { t } = useI18n()
  const visibleRows = rows.slice(0, MAX_VISIBLE_ROWS)
  if (visibleRows.length === 0) {
    return null
  }

  const values = visibleRows.map((row) => metricValue(row, metric))
  const maxValue = Math.max(...values, 0)
  const headingId = `activity-rollup-${id}-title`

  return (
    <section
      aria-labelledby={headingId}
      className="activity-rollup-card"
      data-activity-rollup-group={id}
    >
      <header>
        <h3 id={headingId}>{title}</h3>
        <span>{metricLabel}</span>
      </header>
      <ol>
        {visibleRows.map((row, index) => {
          const value = values[index]
          return (
            <li key={`${row.label}-${index}`}>
              <span className="activity-rollup-label" title={row.label}>
                {row.label}
              </span>
              <strong>
                <span className="sr-only">{metricLabel}: </span>
                {formatMetricValue(row, metric, t)}
              </strong>
              <span
                aria-hidden="true"
                className="activity-rollup-track"
                data-activity-rollup-bar="true"
              >
                <span
                  style={{
                    width: `${maxValue > 0 ? (value / maxValue) * 100 : 0}%`,
                  }}
                />
              </span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function metricLabelKey(metric: ActivityRollupMetric) {
  switch (metric) {
    case 'tokens':
      return 'activity.colTokens'
    case 'cost':
      return 'activity.colCost'
    case 'latency':
      return 'activity.colLatency'
    default:
      return 'activity.colRequests'
  }
}

function metricValue(row: ActivityRollupBarRow, metric: ActivityRollupMetric) {
  switch (metric) {
    case 'tokens':
      return row.tokens
    case 'cost':
      return row.costMicroUsd
    case 'latency':
      return row.avgLatencyMs ?? 0
    default:
      return row.requests
  }
}

function formatMetricValue(
  row: ActivityRollupBarRow,
  metric: ActivityRollupMetric,
  t: ReturnType<typeof useI18n>['t'],
) {
  if (metric === 'cost') {
    return formatKnownCostSubtotal(
      row.costMicroUsd,
      row.unknownCostRequests,
      (microUsd) => `$${(microUsd / 1_000_000).toFixed(4)}`,
      t,
    )
  }
  if (metric === 'latency') {
    return row.avgLatencyMs === null
      ? t('activity.latencyUnavailable')
      : `${Math.round(row.avgLatencyMs).toLocaleString()}ms`
  }
  return metricValue(row, metric).toLocaleString()
}
