// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ActivityBreakdownTable } from './activity-breakdown-table'

vi.mock('#/lib/i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key === 'activity.knownCostSubtotal'
      ? '{cost} known subtotal; {count} requests have unknown cost'
      : key,
  }),
}))

afterEach(cleanup)

describe('activity cost table', () => {
  it('identifies incomplete cost totals without hiding requests or tokens', () => {
    const html = renderToStaticMarkup(<ActivityBreakdownTable
      title="Model usage"
      keyHeader="Model"
      rows={[{ label: 'Embedding model', requests: 2, tokens: 10, costMicroUsd: 0, unknownCostRequests: 1, avgLatencyMs: null }]}
      formatUsd={(value) => `$${(value / 1_000_000).toFixed(2)}`}
    />)
    expect(html).toContain('$0.00 known subtotal; 1 requests have unknown cost')
    expect(html).toContain('<td>2</td><td>10</td>')
  })

  it('sorts each metric accessibly without mutating rows and always keeps unknown latency last', () => {
    const rows = [
      { label: 'Zeta', requests: 2, tokens: 10, costMicroUsd: 100, unknownCostRequests: 0, avgLatencyMs: null },
      { label: 'Alpha', requests: 2, tokens: 30, costMicroUsd: 50, unknownCostRequests: 0, avgLatencyMs: 300 },
      { label: 'Beta', requests: 1, tokens: 30, costMicroUsd: 200, unknownCostRequests: 0, avgLatencyMs: 100 },
    ]
    const originalOrder = rows.map((row) => row.label)
    render(<ActivityBreakdownTable title="Model usage" keyHeader="Model" rows={rows} formatUsd={String}/>)

    const labels = () => within(screen.getByRole('table')).getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[0].textContent)
    const requests = screen.getByRole('button', { name: 'activity.colRequests' })
    const tokens = screen.getByRole('button', { name: 'activity.colTokens' })
    const cost = screen.getByRole('button', { name: 'activity.colCost' })
    const latency = screen.getByRole('button', { name: 'activity.colLatency' })

    expect(requests.closest('th')?.getAttribute('aria-sort')).toBe('descending')
    expect(labels()).toEqual(['Alpha', 'Zeta', 'Beta'])
    fireEvent.click(requests)
    expect(requests.closest('th')?.getAttribute('aria-sort')).toBe('ascending')
    expect(labels()).toEqual(['Beta', 'Alpha', 'Zeta'])

    fireEvent.click(tokens)
    expect(tokens.closest('th')?.getAttribute('aria-sort')).toBe('descending')
    expect(labels()).toEqual(['Alpha', 'Beta', 'Zeta'])
    fireEvent.click(cost)
    expect(labels()).toEqual(['Beta', 'Zeta', 'Alpha'])

    fireEvent.click(latency)
    expect(labels()).toEqual(['Alpha', 'Beta', 'Zeta'])
    fireEvent.click(latency)
    expect(latency.closest('th')?.getAttribute('aria-sort')).toBe('ascending')
    expect(labels()).toEqual(['Beta', 'Alpha', 'Zeta'])
    expect(rows.map((row) => row.label)).toEqual(originalOrder)
    expect(screen.getAllByRole('button').every((button) => button.getAttribute('type') === 'button')).toBe(true)
  })
})
