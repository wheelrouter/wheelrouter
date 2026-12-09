/*
 * activity-breakdown-table.tsx — a single grouped breakdown table for /activity
 * (F3). Renders rows grouped by model / provider / API key with request, token,
 * cost, and latency columns. Pure presentational; the row shape matches
 * @Backend-B4's ActivityRollupRow ({ label, requests, tokens, costMicroUsd,
 * avgLatencyMs }). Money formatting is injected.
 */

import { useMemo, useState } from 'react'

import { useI18n } from '#/lib/i18n'
import { formatKnownCostSubtotal } from '#/lib/usage-cost-display'

export type BreakdownRow = {
  label: string
  requests: number
  tokens: number
  costMicroUsd: number
  unknownCostRequests: number
  avgLatencyMs: number | null
}

type BreakdownTableProps = {
  title: string
  /** First-column header (Model / Provider / API key). */
  keyHeader: string
  rows: ReadonlyArray<BreakdownRow>
  formatUsd: (microUsd: number) => string
}

type BreakdownSortKey = 'requests' | 'tokens' | 'costMicroUsd' | 'avgLatencyMs'
type BreakdownSortDirection = 'ascending' | 'descending'

export function ActivityBreakdownTable({
  formatUsd,
  keyHeader,
  rows,
  title,
}: BreakdownTableProps) {
  const { t } = useI18n()
  const [sortKey, setSortKey] = useState<BreakdownSortKey>('requests')
  const [sortDirection, setSortDirection] =
    useState<BreakdownSortDirection>('descending')
  const sortedRows = useMemo(
    () => sortBreakdownRows(rows, sortKey, sortDirection),
    [rows, sortDirection, sortKey],
  )

  function sortHeader(key: BreakdownSortKey, label: string) {
    const active = sortKey === key
    return (
      <th aria-sort={active ? sortDirection : undefined} scope="col">
        <button
          data-slot="activity-breakdown-sort"
          onClick={() => {
            if (active) {
              setSortDirection((current) =>
                current === 'descending' ? 'ascending' : 'descending',
              )
            } else {
              setSortKey(key)
              setSortDirection('descending')
            }
          }}
          type="button"
        >
          {label}
          <span aria-hidden="true">
            {active ? (sortDirection === 'descending' ? ' ↓' : ' ↑') : ' ↕'}
          </span>
        </button>
      </th>
    )
  }

  return (
    <article className="activity-breakdown-card">
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="activity-breakdown-empty">{t('activity.breakdownEmpty')}</p>
      ) : (
        <table className="activity-breakdown-table">
          <thead>
            <tr>
              <th scope="col">{keyHeader}</th>
              {sortHeader('requests', t('activity.colRequests'))}
              {sortHeader('tokens', t('activity.colTokens'))}
              {sortHeader('costMicroUsd', t('activity.colCost'))}
              {sortHeader('avgLatencyMs', t('activity.colLatency'))}
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((row, index) => (
              <tr key={`${row.label}-${index}`}>
                <td>{row.label}</td>
                <td>{row.requests.toLocaleString()}</td>
                <td>{row.tokens.toLocaleString()}</td>
                <td>{formatKnownCostSubtotal(row.costMicroUsd, row.unknownCostRequests, formatUsd, t)}</td>
                <td>
                  {row.avgLatencyMs === null
                    ? t('activity.latencyUnavailable')
                    : `${Math.round(row.avgLatencyMs).toLocaleString()}ms`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </article>
  )
}

function sortBreakdownRows(
  rows: ReadonlyArray<BreakdownRow>,
  key: BreakdownSortKey,
  direction: BreakdownSortDirection,
): Array<BreakdownRow> {
  return rows
    .map((row, index) => ({ index, row }))
    .sort((left, right) => {
      const leftValue = left.row[key]
      const rightValue = right.row[key]

      if (key === 'avgLatencyMs') {
        if (leftValue === null && rightValue !== null) return 1
        if (leftValue !== null && rightValue === null) return -1
      }

      if (leftValue !== rightValue) {
        const leftNumber = leftValue ?? 0
        const rightNumber = rightValue ?? 0
        const comparison = leftNumber < rightNumber ? -1 : 1
        return direction === 'ascending' ? comparison : -comparison
      }

      const labelComparison = left.row.label.localeCompare(right.row.label)
      return labelComparison || left.index - right.index
    })
    .map(({ row }) => row)
}
