/*
 * activity-charts.tsx — pure-SVG/CSS time-series primitives for /activity (F3).
 *
 * No chart dependency (per F3 dependency rule: do not add npm deps). These are
 * lightweight, responsive SVG charts using a 0..VIEW_W viewBox and CSS classes
 * from activity-analytics.css. `points` is a plain array of numbers already in
 * chronological order; labels/formatting are owned by the caller.
 */

const VIEW_W = 320
const VIEW_H = 96
const PAD = 4

type ChartProps = {
  points: ReadonlyArray<number>
  /** Accessible description of the series (e.g. "Requests over time"). */
  label: string
}

function maxOf(points: ReadonlyArray<number>): number {
  let max = 0
  for (const value of points) {
    if (Number.isFinite(value) && value > max) {
      max = value
    }
  }
  return max
}

/** Vertical bar chart — best for counts (requests, tokens). */
export function BarChart({ label, points }: ChartProps) {
  const max = maxOf(points)

  if (points.length === 0 || max <= 0) {
    return null
  }

  const innerW = VIEW_W - PAD * 2
  const innerH = VIEW_H - PAD * 2
  const slot = innerW / points.length
  const barW = Math.max(1, slot * 0.7)
  const gap = (slot - barW) / 2

  return (
    <svg
      aria-label={label}
      className="activity-chart-svg"
      preserveAspectRatio="none"
      role="img"
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
    >
      <line
        className="activity-chart-axis"
        x1={PAD}
        x2={VIEW_W - PAD}
        y1={VIEW_H - PAD}
        y2={VIEW_H - PAD}
      />
      {points.map((value, index) => {
        const h = max > 0 ? (value / max) * innerH : 0
        const x = PAD + index * slot + gap
        const y = VIEW_H - PAD - h
        return (
          <rect
            className="activity-chart-bar"
            height={h}
            key={index}
            rx={1}
            width={barW}
            x={x}
            y={y}
          />
        )
      })}
    </svg>
  )
}

/**
 * A named numeric series with a render color. Used by the stacked charts and the
 * shared legend. `points` is chronological and aligns 1:1 with other series.
 */
export type ChartSeries = {
  label: string
  color: string
  points: ReadonlyArray<number>
}

function stackedMax(series: ReadonlyArray<ChartSeries>): number {
  const length = series.reduce((n, s) => Math.max(n, s.points.length), 0)
  let max = 0
  for (let i = 0; i < length; i += 1) {
    let sum = 0
    for (const s of series) {
      const v = s.points[i]
      if (Number.isFinite(v) && v > 0) {
        sum += v
      }
    }
    if (sum > max) {
      max = sum
    }
  }
  return max
}

/** Stacked vertical bars — best for token breakdown / cached-vs-uncached. */
export function StackedBarChart({
  label,
  series,
}: {
  label: string
  series: ReadonlyArray<ChartSeries>
}) {
  const max = stackedMax(series)
  const length = series.reduce((n, s) => Math.max(n, s.points.length), 0)

  if (length === 0 || max <= 0) {
    return null
  }

  const innerW = VIEW_W - PAD * 2
  const innerH = VIEW_H - PAD * 2
  const slot = innerW / length
  const barW = Math.max(1, slot * 0.7)
  const gap = (slot - barW) / 2

  return (
    <svg
      aria-label={label}
      className="activity-chart-svg"
      preserveAspectRatio="none"
      role="img"
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
    >
      <line
        className="activity-chart-axis"
        x1={PAD}
        x2={VIEW_W - PAD}
        y1={VIEW_H - PAD}
        y2={VIEW_H - PAD}
      />
      {Array.from({ length }).map((_, index) => {
        const x = PAD + index * slot + gap
        let cursorY = VIEW_H - PAD
        return (
          <g key={index}>
            {series.map((s) => {
              const value = s.points[index] ?? 0
              if (!Number.isFinite(value) || value <= 0) {
                return null
              }
              const h = (value / max) * innerH
              cursorY -= h
              return (
                <rect
                  fill={s.color}
                  height={h}
                  key={s.label}
                  rx={1}
                  width={barW}
                  x={x}
                  y={cursorY}
                />
              )
            })}
          </g>
        )
      })}
    </svg>
  )
}

/** Stacked filled areas — best for usage type (BYOK vs gateway spend). */
export function StackedAreaChart({
  label,
  series,
}: {
  label: string
  series: ReadonlyArray<ChartSeries>
}) {
  const max = stackedMax(series)
  const length = series.reduce((n, s) => Math.max(n, s.points.length), 0)

  if (length === 0 || max <= 0) {
    return null
  }

  const innerW = VIEW_W - PAD * 2
  const innerH = VIEW_H - PAD * 2
  const stepX = length > 1 ? innerW / (length - 1) : 0
  const baseY = VIEW_H - PAD
  const xAt = (index: number) => (length > 1 ? PAD + index * stepX : VIEW_W / 2)

  // Running cumulative top edge per index, so each area stacks atop the previous.
  const cumulative = new Array<number>(length).fill(0)

  return (
    <svg
      aria-label={label}
      className="activity-chart-svg"
      preserveAspectRatio="none"
      role="img"
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
    >
      <line
        className="activity-chart-axis"
        x1={PAD}
        x2={VIEW_W - PAD}
        y1={baseY}
        y2={baseY}
      />
      {series.map((s) => {
        const lowerEdge = cumulative.map((value) => baseY - (value / max) * innerH)
        const upperValues = cumulative.map(
          (value, index) => value + Math.max(0, s.points[index] ?? 0),
        )
        const upperEdge = upperValues.map((value) => baseY - (value / max) * innerH)
        for (let i = 0; i < length; i += 1) {
          cumulative[i] = upperValues[i]
        }

        const top = upperEdge
          .map((y, index) => `${index === 0 ? 'M' : 'L'} ${xAt(index)} ${y}`)
          .join(' ')
        const bottom = lowerEdge
          .map((y, index) => `L ${xAt(length - 1 - index)} ${y}`)
          .reverse()
          .join(' ')
        const d = `${top} ${bottom} Z`

        return <path d={d} fill={s.color} key={s.label} opacity={0.75} />
      })}
    </svg>
  )
}

/** Shared color legend for the stacked charts. */
export function ChartLegend({ items }: { items: ReadonlyArray<{ label: string; color: string }> }) {
  return (
    <ul className="activity-chart-legend">
      {items.map((item) => (
        <li key={item.label}>
          <span
            aria-hidden="true"
            className="activity-chart-legend-swatch"
            style={{ background: item.color }}
          />
          {item.label}
        </li>
      ))}
    </ul>
  )
}

/** Line + area chart — best for rates/averages (cost, latency). */
export function LineChart({ label, points }: ChartProps) {
  const max = maxOf(points)

  if (points.length === 0 || max <= 0) {
    return null
  }

  const innerW = VIEW_W - PAD * 2
  const innerH = VIEW_H - PAD * 2
  const stepX = points.length > 1 ? innerW / (points.length - 1) : 0
  const baseY = VIEW_H - PAD

  const coords = points.map((value, index) => {
    const x = points.length > 1 ? PAD + index * stepX : VIEW_W / 2
    const y = baseY - (max > 0 ? (value / max) * innerH : 0)
    return { x, y }
  })

  const linePath = coords
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ')

  const first = coords[0]
  const last = coords[coords.length - 1]
  const areaPath = `${linePath} L ${last.x} ${baseY} L ${first.x} ${baseY} Z`

  return (
    <svg
      aria-label={label}
      className="activity-chart-svg"
      preserveAspectRatio="none"
      role="img"
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
    >
      <line
        className="activity-chart-axis"
        x1={PAD}
        x2={VIEW_W - PAD}
        y1={baseY}
        y2={baseY}
      />
      <path className="activity-chart-area" d={areaPath} />
      <path className="activity-chart-line" d={linePath} />
      {coords.length === 1 ? (
        <circle className="activity-chart-dot" cx={coords[0].x} cy={coords[0].y} r={2.5} />
      ) : null}
    </svg>
  )
}
