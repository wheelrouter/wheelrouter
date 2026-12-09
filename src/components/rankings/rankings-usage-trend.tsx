/*
 * rankings-usage-trend.tsx — aggregate usage-over-time line/area chart for the
 * public /rankings page.
 *
 * Honest by construction: it charts ONLY the real per-week token totals already
 * loaded via listRankingModelWeeklySeries (summed across every model per weekly
 * bucket). No new data layer, no synthesized points. When the loaded series is
 * empty or all-zero (e.g. a fresh local database with little history), it renders
 * an explicit empty state instead of inventing a trend.
 *
 * Pure inline SVG so no chart dependency is added; it reuses the shared
 * activity-analytics.css line/area/axis classes for visual consistency.
 */

import './rankings-usage-trend.css'

const VIEW_W = 640
const VIEW_H = 160
const PAD_X = 8
const PAD_TOP = 12
const PAD_BOTTOM = 8

type UsageTrendCopy = {
  title: string
  subtitle: string
  empty: string
  totalLabel: string
  peakLabel: string
  ariaSeries: string
}

const USAGE_TREND_COPY: Record<'en' | 'zh', UsageTrendCopy> = {
  en: {
    title: 'Usage trend',
    subtitle: 'Total tokens processed per week across all ranked models.',
    empty:
      'Not enough completed usage history yet to plot a weekly trend. Once the gateway records more traffic, tokens per week will chart here.',
    totalLabel: 'Total tokens',
    peakLabel: 'Peak week',
    ariaSeries: 'Total tokens per week',
  },
  zh: {
    title: '用量趋势',
    subtitle: '所有上榜模型每周处理的总 token 数。',
    empty:
      '目前完成的用量历史还不足以绘制每周趋势。当网关记录到更多流量后，每周 token 数将在此显示。',
    totalLabel: '总 token',
    peakLabel: '峰值周',
    ariaSeries: '每周总 token',
  },
}

function formatCompact(value: number, locale: string): string {
  return new Intl.NumberFormat(locale.startsWith('zh') ? 'zh-CN' : 'en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value)
}

export function RankingsUsageTrend({
  labels,
  points,
  locale,
}: {
  /** Weekly period labels (MM-DD), chronological, aligned 1:1 with points. */
  labels: ReadonlyArray<string>
  /** Total tokens per week, chronological. Real values only. */
  points: ReadonlyArray<number>
  locale: string
}) {
  const copy = USAGE_TREND_COPY[locale.startsWith('zh') ? 'zh' : 'en']
  const max = points.reduce((m, v) => (Number.isFinite(v) && v > m ? v : m), 0)
  const total = points.reduce((sum, v) => sum + (Number.isFinite(v) ? v : 0), 0)
  const hasData = points.length > 0 && max > 0

  if (!hasData) {
    return (
      <section
        className="ranking-chart"
        aria-label={copy.title}
        data-rankings-usage-trend="empty"
      >
        <div className="ranking-chart-head">
          <div>
            <h2>{copy.title}</h2>
            <p className="muted ranking-leaderboard-sub">{copy.subtitle}</p>
          </div>
        </div>
        <p className="muted">{copy.empty}</p>
      </section>
    )
  }

  const innerW = VIEW_W - PAD_X * 2
  const innerH = VIEW_H - PAD_TOP - PAD_BOTTOM
  const baseY = VIEW_H - PAD_BOTTOM
  const stepX = points.length > 1 ? innerW / (points.length - 1) : 0
  const xAt = (index: number) =>
    points.length > 1 ? PAD_X + index * stepX : VIEW_W / 2
  const yAt = (value: number) => baseY - (max > 0 ? (value / max) * innerH : 0)

  const coords = points.map((value, index) => ({
    x: xAt(index),
    y: yAt(Number.isFinite(value) ? value : 0),
  }))
  const linePath = coords
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ')
  const first = coords[0]
  const last = coords[coords.length - 1]
  const areaPath = `${linePath} L ${last.x} ${baseY} L ${first.x} ${baseY} Z`

  const peakIndex = points.reduce(
    (best, value, index) => (value > points[best] ? index : best),
    0,
  )
  const peakLabel = labels[peakIndex] ?? ''

  // Accessible per-point description so screen readers get the real numbers, not
  // just an opaque path.
  const seriesDescription = points
    .map(
      (value, index) =>
        `${labels[index] ?? `#${index + 1}`}: ${Math.round(value).toLocaleString()}`,
    )
    .join(', ')

  return (
    <section
      className="ranking-chart"
      aria-label={copy.title}
      data-rankings-usage-trend="chart"
    >
      <div className="ranking-chart-head">
        <div>
          <h2>{copy.title}</h2>
          <p className="muted ranking-leaderboard-sub">{copy.subtitle}</p>
        </div>
        <dl className="rankings-usage-trend-stats">
          <div>
            <dt>{copy.totalLabel}</dt>
            <dd>{formatCompact(total, locale)}</dd>
          </div>
          <div>
            <dt>{copy.peakLabel}</dt>
            <dd>{peakLabel}</dd>
          </div>
        </dl>
      </div>

      <figure className="rankings-usage-trend-figure">
        <svg
          className="activity-chart-svg rankings-usage-trend-svg"
          preserveAspectRatio="none"
          role="img"
          aria-label={`${copy.ariaSeries}. ${seriesDescription}`}
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        >
          <line
            className="activity-chart-axis"
            x1={PAD_X}
            x2={VIEW_W - PAD_X}
            y1={baseY}
            y2={baseY}
          />
          <path className="activity-chart-area" d={areaPath} />
          <path className="activity-chart-line" d={linePath} />
          {coords.map((point, index) => (
            <circle
              className="activity-chart-dot"
              cx={point.x}
              cy={point.y}
              key={index}
              r={coords.length === 1 ? 3 : 2}
            />
          ))}
        </svg>
        <div className="rankings-usage-trend-axis" aria-hidden="true">
          <span>{formatCompact(max, locale)}</span>
          <span>0</span>
        </div>
      </figure>

      <ol className="rankings-usage-trend-labels" aria-hidden="true">
        {labels.map((label, index) => (
          <li key={`${label}-${index}`}>{label}</li>
        ))}
      </ol>
    </section>
  )
}
