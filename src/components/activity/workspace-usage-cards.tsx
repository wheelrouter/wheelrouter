/*
 * workspace-usage-cards.tsx — the three "This Week's Usage" cards on the
 * workspace Overview (OpenRouter parity). Replaces the previous static gray
 * placeholders with real 7-day Spend / Requests / Tokens plus a mini sparkline.
 *
 * Data: client-fetched via getActivityAnalytics (same pattern as
 * ActivityAnalyticsPanel) so no server-only module enters the client bundle.
 * The analytics fn validates access and filters events to this workspace.
 */

import { useEffect, useState } from 'react'

import { useI18n } from '#/lib/i18n'
import { formatKnownCostSubtotal } from '#/lib/usage-cost-display'
import { getActivityAnalytics } from '#/lib/usage'

type WeekTotals = {
  costMicroUsd: number
  unknownCostRequests: number
  requests: number
  totalTokens: number
}

type WeekPoints = {
  cost: ReadonlyArray<number>
  requests: ReadonlyArray<number>
  tokens: ReadonlyArray<number>
}

function MiniSpark({ points }: { points: ReadonlyArray<number> }) {
  const max = points.reduce((m, v) => (Number.isFinite(v) && v > m ? v : m), 0)
  return (
    <svg width="60" height="36" viewBox="0 0 60 36" fill="none" aria-hidden="true">
      {points.map((value, i) => {
        const h = max > 0 ? Math.max(2, (value / max) * 32) : 4
        return (
          <rect
            key={i}
            x={i * 9}
            y={36 - h}
            width="6"
            height={h}
            rx="2"
            fill={max > 0 && value > 0 ? 'var(--brand-orange)' : '#e2e4ef'}
          />
        )
      })}
    </svg>
  )
}

export function WorkspaceUsageCards({ workspaceId }: { workspaceId: string }) {
  const { t } = useI18n()
  const [totals, setTotals] = useState<WeekTotals | null>(null)
  const [points, setPoints] = useState<WeekPoints | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    setTotals(null)
    setPoints(null)
    setFailed(false)
    void getActivityAnalytics({ data: { window: '7d', workspaceId } })
      .then((result) => {
        if (cancelled) {
          return
        }
        const data = result as {
          totals: WeekTotals
          timeSeries: ReadonlyArray<{
            costMicroUsd: number
            requests: number
            totalTokens: number
          }>
        }
        setTotals({
          costMicroUsd: data.totals.costMicroUsd,
          unknownCostRequests: data.totals.unknownCostRequests,
          requests: data.totals.requests,
          totalTokens: data.totals.totalTokens,
        })
        setPoints({
          cost: data.timeSeries.map((p) => p.costMicroUsd),
          requests: data.timeSeries.map((p) => p.requests),
          tokens: data.timeSeries.map((p) => p.totalTokens),
        })
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  const cards = [
    {
      key: 'spend',
      empty: t('wsUsage.noSpend'),
      value: totals ? formatKnownCostSubtotal(totals.costMicroUsd, totals.unknownCostRequests, (microUsd) => `$${(microUsd / 1_000_000).toFixed(2)}`, t) : null,
      hasValue: (totals?.costMicroUsd ?? 0) > 0 || (totals?.unknownCostRequests ?? 0) > 0,
      points: points?.cost ?? [],
    },
    {
      key: 'requests',
      empty: t('wsUsage.noRequests'),
      value: totals ? totals.requests.toLocaleString() : null,
      hasValue: (totals?.requests ?? 0) > 0,
      points: points?.requests ?? [],
    },
    {
      key: 'tokens',
      empty: t('wsUsage.noTokens'),
      value: totals ? totals.totalTokens.toLocaleString() : null,
      hasValue: (totals?.totalTokens ?? 0) > 0,
      points: points?.tokens ?? [],
    },
  ]

  if (failed) return <p role="alert" className="workspace-form-error">{t('workspaceUi.usageLoadError')}</p>
  if (!totals) return <p role="status">{t('workspaces.common.loading')}</p>

  return (
    <div className="ws-usage-cards">
      {cards.map((card) => (
        <div className="ws-usage-card" key={card.key}>
          <MiniSpark points={card.points} />
          {card.hasValue ? (
            <strong style={{ fontSize: '1.25rem', fontWeight: 650 }}>{card.value}</strong>
          ) : (
            <span style={{ fontSize: '0.8125rem', color: '#9ca3af' }}>{card.empty}</span>
          )}
        </div>
      ))}
    </div>
  )
}
