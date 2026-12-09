// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { getActivityAnalyticsMock } = vi.hoisted(() => ({
  getActivityAnalyticsMock: vi.fn(),
}))

vi.mock('#/lib/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('#/lib/usage', () => ({
  getActivityAnalytics: getActivityAnalyticsMock,
}))

import { ActivityAnalyticsPanel } from './activity-analytics-panel'

const analytics = {
  window: '30d',
  rollupMetric: 'requests',
  bucketUnit: 'day',
  rangeStart: '2026-08-24T00:00:00.000Z',
  totals: {
    requests: 12,
    totalTokens: 340,
    costMicroUsd: 12_500,
    unknownCostRequests: 0,
    unknownByokCostRequests: 0,
    unknownSpendCostRequests: 0,
    avgLatencyMs: 240,
    promptTokens: 200,
    completionTokens: 140,
    cachedTokens: 40,
    spendMicroUsd: 10_000,
    byokMicroUsd: 2_500,
    cacheHitRate: 0.2,
  },
  timeSeries: [{
    bucketStart: '2026-09-22T00:00:00.000Z',
    requests: 12,
    totalTokens: 340,
    costMicroUsd: 12_500,
    unknownCostRequests: 0,
    unknownByokCostRequests: 0,
    unknownSpendCostRequests: 0,
    avgLatencyMs: 240,
    p50LatencyMs: 220,
    promptTokens: 200,
    completionTokens: 140,
    cachedTokens: 40,
    spendMicroUsd: 10_000,
    byokMicroUsd: 2_500,
  }],
  byModel: [{ label: 'Model A', requests: 7, tokens: 210, costMicroUsd: 8_000, unknownCostRequests: 0, avgLatencyMs: 220 }],
  byProvider: [{ label: 'Provider A', requests: 5, tokens: 180, costMicroUsd: 6_000, unknownCostRequests: 0, avgLatencyMs: 200 }],
  byKey: [{ label: 'Key A', requests: 3, tokens: 90, costMicroUsd: 3_000, unknownCostRequests: 0, avgLatencyMs: 180 }],
  byApp: [],
}

afterEach(() => {
  cleanup()
  getActivityAnalyticsMock.mockReset()
})

describe('ActivityAnalyticsPanel', () => {
  it('exposes connected tabs and switches the visible analytics panel', async () => {
    getActivityAnalyticsMock.mockResolvedValue(analytics)
    render(<ActivityAnalyticsPanel workspaceId="workspace-1" />)

    expect((await screen.findAllByText('12')).length).toBeGreaterThan(0)
    const overview = screen.getByRole('tab', { name: 'accountParity.overview' })
    const trends = screen.getByRole('tab', { name: 'accountParity.trends' })
    const explore = screen.getByRole('tab', { name: 'accountParity.explore' })

    expect(overview.getAttribute('aria-controls')).toBe('activity-panel-overview')
    expect(document.getElementById('activity-panel-overview')?.hidden).toBe(false)
    expect(trends.tabIndex).toBe(-1)

    fireEvent.click(trends)
    expect(trends.getAttribute('aria-selected')).toBe('true')
    expect(trends.tabIndex).toBe(0)
    expect(document.getElementById('activity-panel-overview')?.hidden).toBe(true)
    expect(document.getElementById('activity-panel-trends')?.hidden).toBe(false)

    fireEvent.click(explore)
    expect(document.getElementById('activity-panel-explore')?.hidden).toBe(false)
    expect(screen.getByRole('region', { name: 'activity.breakdownByModel' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'activity.breakdownByProvider' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'activity.breakdownByKey' })).toBeTruthy()

    const guardrails = screen.getByRole('tab', { name: 'activityHome.guardrails' })
    fireEvent.keyDown(explore, { key: 'ArrowRight' })
    expect(guardrails.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(guardrails)
    fireEvent.keyDown(guardrails, { key: 'ArrowRight' })
    expect(overview.getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(overview, { key: 'End' })
    expect(document.activeElement).toBe(guardrails)
    fireEvent.keyDown(guardrails, { key: 'Home' })
    expect(document.activeElement).toBe(overview)
  })

  it('reloads the selected activity window within the workspace scope', async () => {
    getActivityAnalyticsMock.mockResolvedValue(analytics)
    render(<ActivityAnalyticsPanel workspaceId="workspace-1" />)
    await screen.findAllByText('12')

    fireEvent.change(screen.getByRole('combobox', { name: 'activity.periodLabel' }), { target: { value: '7d' } })

    await waitFor(() => {
      expect(getActivityAnalyticsMock).toHaveBeenLastCalledWith({
        data: { metric: 'requests', window: '7d', workspaceId: 'workspace-1' },
      })
    })
  })

  it('reloads analytics when the selected workspace changes', async () => {
    getActivityAnalyticsMock.mockResolvedValue(analytics)
    const { rerender } = render(
      <ActivityAnalyticsPanel workspaceId="workspace-1" />,
    )
    await screen.findAllByText('12')

    rerender(<ActivityAnalyticsPanel workspaceId="workspace-2" />)

    await waitFor(() => {
      expect(getActivityAnalyticsMock).toHaveBeenLastCalledWith({
        data: { metric: 'requests', window: '30d', workspaceId: 'workspace-2' },
      })
    })
    expect(getActivityAnalyticsMock).toHaveBeenCalledTimes(2)
  })

  it('reloads analytics for a selected provider and omits all-provider scope', async () => {
    getActivityAnalyticsMock.mockResolvedValue(analytics)
    const { rerender } = render(
      <ActivityAnalyticsPanel provider="openai" workspaceId="workspace-1" />,
    )

    await waitFor(() => {
      expect(getActivityAnalyticsMock).toHaveBeenLastCalledWith({
        data: {
          provider: 'openai',
          metric: 'requests',
          window: '30d',
          workspaceId: 'workspace-1',
        },
      })
    })

    rerender(
      <ActivityAnalyticsPanel provider="all" workspaceId="workspace-1" />,
    )
    await waitFor(() => {
      expect(getActivityAnalyticsMock).toHaveBeenLastCalledWith({
        data: { metric: 'requests', window: '30d', workspaceId: 'workspace-1' },
      })
    })
    expect(getActivityAnalyticsMock).toHaveBeenCalledTimes(2)
  })

  it('reloads analytics for a selected status and omits all-status scope', async () => {
    getActivityAnalyticsMock.mockResolvedValue(analytics)
    const { rerender } = render(
      <ActivityAnalyticsPanel status="error" workspaceId="workspace-1" />,
    )

    await waitFor(() => {
      expect(getActivityAnalyticsMock).toHaveBeenLastCalledWith({
        data: {
          status: 'error',
          metric: 'requests',
          window: '30d',
          workspaceId: 'workspace-1',
        },
      })
    })

    rerender(
      <ActivityAnalyticsPanel status="all" workspaceId="workspace-1" />,
    )
    await waitFor(() => {
      expect(getActivityAnalyticsMock).toHaveBeenLastCalledWith({
        data: { metric: 'requests', window: '30d', workspaceId: 'workspace-1' },
      })
    })
    expect(getActivityAnalyticsMock).toHaveBeenCalledTimes(2)
  })

  it('refetches token-ranked rollups without dropping active filters', async () => {
    getActivityAnalyticsMock.mockResolvedValue(analytics)
    render(
      <ActivityAnalyticsPanel
        provider="openai"
        status="success"
        workspaceId="workspace-1"
      />,
    )
    await screen.findAllByText('12')

    fireEvent.click(screen.getByRole('tab', { name: 'accountParity.explore' }))
    fireEvent.click(within(
      screen.getByRole('group', { name: 'activity.rollupMetric' }),
    ).getByRole('button', { name: 'activity.colTokens' }))

    await waitFor(() => {
      expect(getActivityAnalyticsMock).toHaveBeenLastCalledWith({
        data: {
          metric: 'tokens',
          provider: 'openai',
          status: 'success',
          window: '30d',
          workspaceId: 'workspace-1',
        },
      })
    })
    expect(getActivityAnalyticsMock).toHaveBeenCalledTimes(2)
  })

  it('refetches cost and latency rollups without dropping active filters', async () => {
    getActivityAnalyticsMock.mockResolvedValue(analytics)
    render(
      <ActivityAnalyticsPanel provider="openai" status="error" workspaceId="workspace-1" />,
    )
    await screen.findAllByText('12')
    fireEvent.click(screen.getByRole('tab', { name: 'accountParity.explore' }))
    const metricGroup = screen.getByRole('group', { name: 'activity.rollupMetric' })

    fireEvent.click(within(metricGroup).getByRole('button', { name: 'activity.colCost' }))
    await waitFor(() => expect(getActivityAnalyticsMock).toHaveBeenLastCalledWith({
      data: { metric: 'cost', provider: 'openai', status: 'error', window: '30d', workspaceId: 'workspace-1' },
    }))

    await screen.findByRole('group', { name: 'activity.rollupMetric' })
    fireEvent.click(within(
      screen.getByRole('group', { name: 'activity.rollupMetric' }),
    ).getByRole('button', { name: 'activity.colLatency' }))
    await waitFor(() => expect(getActivityAnalyticsMock).toHaveBeenLastCalledWith({
      data: { metric: 'latency', provider: 'openai', status: 'error', window: '30d', workspaceId: 'workspace-1' },
    }))
  })

  it('lets users retry a failed analytics request without reloading the page', async () => {
    getActivityAnalyticsMock
      .mockRejectedValueOnce(new Error('temporary failure'))
      .mockResolvedValueOnce(analytics)
    render(<ActivityAnalyticsPanel workspaceId="workspace-1" />)

    expect((await screen.findByRole('alert')).textContent).toContain(
      'activity.analyticsError',
    )
    fireEvent.click(screen.getByRole('button', { name: 'common.retry' }))

    expect((await screen.findAllByText('12')).length).toBeGreaterThan(0)
    expect(getActivityAnalyticsMock).toHaveBeenCalledTimes(2)
    expect(getActivityAnalyticsMock).toHaveBeenLastCalledWith({
      data: { metric: 'requests', window: '30d', workspaceId: 'workspace-1' },
    })
  })

  it('keeps all five metrics and both ranking cards visible with no usage', async () => {
    getActivityAnalyticsMock.mockResolvedValue({
      ...analytics, timeSeries: [], byKey: [], byApp: [], byModel: [],
      totals: { ...analytics.totals, requests: 0, totalTokens: 0, promptTokens: 0, costMicroUsd: 0 },
    })
    render(<ActivityAnalyticsPanel showPageHeader />)
    await screen.findAllByText('activityHome.emptyWindow')
    expect(screen.getAllByRole('tab')).toHaveLength(4)
    expect(screen.getByRole('tabpanel').id).toBe('activity-panel-overview')
    expect(document.querySelectorAll('.activity-metric-card')).toHaveLength(5)
    expect(screen.getAllByText('$0.00').length).toBeGreaterThan(0)
    expect(screen.getByText('activityHome.topKeys')).toBeTruthy()
    expect(screen.getByText('activityHome.topApps')).toBeTruthy()
  })

  it('loads enforcement activity in the same workspace and period, then restores the original status', async () => {
    getActivityAnalyticsMock.mockResolvedValue(analytics)
    render(<ActivityAnalyticsPanel provider="openai" status="success" workspaceId="workspace-1" />)
    await screen.findAllByText('12')
    fireEvent.click(screen.getByRole('tab', { name: 'activityHome.guardrails' }))
    await waitFor(() => expect(getActivityAnalyticsMock).toHaveBeenLastCalledWith({
      data: { metric: 'requests', window: '30d', workspaceId: 'workspace-1', provider: 'openai', status: 'guardrail' },
    }))
    const configure = await screen.findByRole('link', { name: 'activityHome.configure' })
    expect(configure.getAttribute('href')).toContain('workspace_id=workspace-1')
    expect(configure.getAttribute('href')).toContain('#guardrails')
    fireEvent.click(screen.getByRole('tab', { name: 'accountParity.overview' }))
    await waitFor(() => expect(getActivityAnalyticsMock).toHaveBeenLastCalledWith({
      data: { metric: 'requests', window: '30d', workspaceId: 'workspace-1', provider: 'openai', status: 'success' },
    }))
  })

  it('restores a linked tab and period, reports scope changes, and dismisses the banner', async () => {
    getActivityAnalyticsMock.mockResolvedValue(analytics)
    const onScopeChange = vi.fn()
    render(<ActivityAnalyticsPanel showPageHeader initialView="explore" initialWindow="7d" onScopeChange={onScopeChange} />)
    await screen.findByRole('tabpanel')
    expect(screen.getByRole('tabpanel').id).toBe('activity-panel-explore')
    expect(getActivityAnalyticsMock).toHaveBeenLastCalledWith({ data: { metric: 'requests', window: '7d', workspaceId: undefined } })
    fireEvent.change(screen.getByRole('combobox', { name: 'activity.periodLabel' }), { target: { value: '24h' } })
    expect(onScopeChange).toHaveBeenCalledWith({ activity_window: '24h' })
    fireEvent.click(screen.getByRole('tab', { name: 'accountParity.overview' }))
    expect(onScopeChange).toHaveBeenCalledWith({ activity_view: 'overview' })
    fireEvent.click(screen.getByRole('button', { name: 'activityHome.dismiss' }))
    expect(screen.queryByText('activityHome.connectTitle')).toBeNull()
  })

  it('includes the fourth tab in keyboard navigation even before usage loads', () => {
    getActivityAnalyticsMock.mockReturnValue(new Promise(() => {}))
    render(<ActivityAnalyticsPanel />)
    const overview = screen.getByRole('tab', { name: 'accountParity.overview' })
    fireEvent.keyDown(overview, { key: 'End' })
    expect(screen.getByRole('tab', { name: 'activityHome.guardrails' }).getAttribute('aria-selected')).toBe('true')
  })
  it('applies supported filters and keeps them while changing periods', async () => {
    getActivityAnalyticsMock.mockResolvedValue(analytics)
    render(<ActivityAnalyticsPanel showPageHeader workspaceId="workspace-1" />)
    await screen.findAllByText('12')
    fireEvent.click(screen.getByRole('button', { name: 'activityHome.filters' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'activity.colProvider' }), { target: { value: 'openai' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'activityHome.status' }), { target: { value: 'error' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'activity.periodLabel' }), { target: { value: '7d' } })
    await waitFor(() => expect(getActivityAnalyticsMock).toHaveBeenLastCalledWith({
      data: { metric: 'requests', window: '7d', workspaceId: 'workspace-1', provider: 'openai', status: 'error' },
    }))
    fireEvent.click(screen.getByRole('button', { name: 'activityHome.clearFilters' }))
    await waitFor(() => expect(getActivityAnalyticsMock).toHaveBeenLastCalledWith({
      data: { metric: 'requests', window: '7d', workspaceId: 'workspace-1' },
    }))
  })

  it('does not show the previous workspace data while the next scope loads', async () => {
    getActivityAnalyticsMock.mockResolvedValueOnce(analytics).mockReturnValue(new Promise(() => {}))
    const { rerender } = render(<ActivityAnalyticsPanel workspaceId="workspace-1" />)
    await screen.findAllByText('12')
    rerender(<ActivityAnalyticsPanel workspaceId="workspace-2" />)
    expect(screen.queryByRole('tabpanel')).toBeNull()
    expect(screen.getByText('activity.analyticsLoading')).toBeTruthy()
  })

})
