// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ActivityRollupBars } from './activity-rollup-bars'

vi.mock('#/lib/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

afterEach(cleanup)

describe('ActivityRollupBars', () => {
  const rowMetrics = {
    costMicroUsd: 0,
    unknownCostRequests: 0,
    avgLatencyMs: null,
  }

  it('renders the first eight server-ordered rows with visible request counts', () => {
    const byModel = Array.from({ length: 10 }, (_, index) => ({
      label: `Model ${index + 1}`,
      ...rowMetrics,
      requests: 10 - index,
      tokens: (index + 1) * 100,
    }))

    render(
      <ActivityRollupBars
        byApp={[]}
        byKey={[{ ...rowMetrics, label: 'Production key', requests: 4, tokens: 400 }]}
        byModel={byModel}
        byProvider={[{ ...rowMetrics, label: 'OpenAI', requests: 7, tokens: 700 }]}
        metric="requests"
        onMetricChange={() => {}}
      />,
    )

    const modelGroup = screen.getByRole('region', {
      name: 'activity.breakdownByModel',
    })
    const modelRows = within(modelGroup).getAllByRole('listitem')
    expect(modelRows).toHaveLength(8)
    expect(
      modelRows.map((row) =>
        row.querySelector('.activity-rollup-label')?.textContent,
      ),
    ).toEqual(byModel.slice(0, 8).map((row) => row.label))
    expect(within(modelGroup).getByText('Model 1')).toBeTruthy()
    expect(within(modelGroup).queryByText('Model 9')).toBeNull()
    expect(within(modelGroup).getByText('10')).toBeTruthy()
    expect(
      modelGroup.querySelectorAll('[data-activity-rollup-bar="true"][aria-hidden="true"]'),
    ).toHaveLength(8)
    expect(screen.getByRole('region', { name: 'activity.breakdownByProvider' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'activity.breakdownByKey' })).toBeTruthy()
  })

  it('omits individual empty groups', () => {
    render(
      <ActivityRollupBars
        byApp={[]}
        byKey={[]}
        byModel={[{ ...rowMetrics, label: 'Model A', requests: 2, tokens: 20 }]}
        byProvider={[]}
        metric="requests"
        onMetricChange={() => {}}
      />,
    )
    expect(screen.getByRole('region', { name: 'activity.breakdownByModel' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'activity.breakdownByProvider' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'activity.breakdownByKey' })).toBeNull()
  })

  it('does not render a chart container when every rollup is empty', () => {
    const { container } = render(
      <ActivityRollupBars
        byApp={[]}
        byKey={[]}
        byModel={[]}
        byProvider={[]}
        metric="requests"
        onMetricChange={() => {}}
      />,
    )
    expect(container.firstChild).toBeNull()
  })

  it('uses token values and requests a server refetch when the metric changes', () => {
    const onMetricChange = vi.fn()
    render(
      <ActivityRollupBars
        byApp={[]}
        byKey={[]}
        byModel={[
          { ...rowMetrics, label: 'Server first', requests: 1, tokens: 25 },
          { ...rowMetrics, label: 'Server second', requests: 9, tokens: 100 },
        ]}
        byProvider={[]}
        metric="tokens"
        onMetricChange={onMetricChange}
      />,
    )

    const group = screen.getByRole('group', { name: 'activity.rollupMetric' })
    const tokenButton = within(group).getByRole('button', { name: 'activity.colTokens' })
    const requestButton = within(group).getByRole('button', { name: 'activity.colRequests' })
    expect(tokenButton.getAttribute('aria-pressed')).toBe('true')
    expect(tokenButton.getAttribute('type')).toBe('button')
    const rows = within(screen.getByRole('region')).getAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([
      'Server firstactivity.colTokens: 25',
      'Server secondactivity.colTokens: 100',
    ])
    expect(rows[0].querySelector<HTMLElement>('.activity-rollup-track > span')?.style.width).toBe('25%')
    expect(rows[1].querySelector<HTMLElement>('.activity-rollup-track > span')?.style.width).toBe('100%')

    fireEvent.click(requestButton)
    expect(onMetricChange).toHaveBeenCalledWith('requests')
  })

  it('formats known cost uncertainty and scales bars using known cost', () => {
    render(
      <ActivityRollupBars
        byApp={[]}
        byKey={[]}
        byModel={[
          { ...rowMetrics, label: 'Known', requests: 2, tokens: 20, costMicroUsd: 2_000_000 },
          { ...rowMetrics, label: 'Partial', requests: 3, tokens: 30, costMicroUsd: 1_000_000, unknownCostRequests: 1 },
        ]}
        byProvider={[]}
        metric="cost"
        onMetricChange={() => {}}
      />,
    )

    const rows = screen.getAllByRole('listitem')
    expect(rows[0].textContent).toContain('$2.0000')
    expect(rows[1].textContent).toContain('activity.knownCostSubtotal')
    expect(rows[1].querySelector<HTMLElement>('.activity-rollup-track > span')?.style.width).toBe('50%')
  })

  it('shows unavailable latency safely and scales only known averages', () => {
    const onMetricChange = vi.fn()
    render(
      <ActivityRollupBars
        byApp={[{ ...rowMetrics, label: 'No sample', requests: 3, tokens: 30 }]}
        byKey={[]}
        byModel={[{ ...rowMetrics, label: 'Measured', requests: 2, tokens: 20, avgLatencyMs: 250 }]}
        byProvider={[]}
        metric="latency"
        onMetricChange={onMetricChange}
      />,
    )

    expect(screen.getByText('250ms')).toBeTruthy()
    expect(screen.getByText('activity.latencyUnavailable')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'activity.colCost' }))
    expect(onMetricChange).toHaveBeenCalledWith('cost')
  })
})
