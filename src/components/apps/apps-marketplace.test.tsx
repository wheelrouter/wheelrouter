// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppsMarketplace, compactAppTokens } from './apps-marketplace'

vi.mock('#/lib/i18n', () => ({ useI18n: () => ({ locale: 'en' }) }))
afterEach(cleanup)
describe('Apps marketplace', () => {
  it('keeps imported OpenRouter usage separate from local gateway data', () => {
    render(<AppsMarketplace localRankings={[]} developerResources={<p>Gateway export</p>}/>)
    expect(screen.getByRole('combobox', { name: 'Data source' }).textContent).toContain('OpenRouter public rankings')
    expect(screen.getAllByRole('link', { name: /Hermes Agent/ }).every((link) => link.getAttribute('href')?.startsWith('https://openrouter.ai/apps/'))).toBe(true)
    fireEvent.change(screen.getByRole('combobox', { name: 'Data source' }), { target: { value: 'gateway' } })
    expect(screen.queryByRole('link', { name: /Hermes Agent/ })).toBeNull()
    expect(screen.getAllByText('No public app usage yet.').length).toBeGreaterThan(0)
    expect(screen.queryByRole('combobox', { name: 'Ranking period' })).toBeNull()
    expect(screen.getAllByRole('link', { name: 'Register an app' })[0].getAttribute('href')).toBe('/dashboard#apps')
  })

  it('filters and paginates the selected ranking period', () => {
    render(<AppsMarketplace localRankings={[]} developerResources={null}/>)
    const global = screen.getByRole('region', { name: 'Global Ranking' })
    expect(within(global).getAllByRole('listitem')).toHaveLength(20)
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(within(global).getByText('21–40 of 60')).toBeTruthy()
    fireEvent.change(screen.getByRole('combobox', { name: 'Ranking period' }), { target: { value: 'week' } })
    expect(within(global).getByText('1–20 of 60')).toBeTruthy()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Hermes Agent' } })
    expect(within(global).getAllByRole('listitem')).toHaveLength(1)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'no-such-app-987654' } })
    expect(within(global).getByText('No apps match these filters.')).toBeTruthy()
    fireEvent.click(within(global).getAllByRole('button', { name: 'Clear filters' })[0])
    expect(within(global).getAllByRole('listitem')).toHaveLength(20)
  })

  it('ranks real gateway apps by tokens without leaking public totals', () => {
    render(<AppsMarketplace localRankings={[{ appId: 'local-1', appTitle: 'Local Agent', appUrl: 'https://example.com', categories: ['coding'], totalTokens: 1200, requests: 3, currentWindowRequests: 3, previousWindowRequests: 1 }]} developerResources={null}/>)
    fireEvent.change(screen.getByRole('combobox', { name: 'Data source' }), { target: { value: 'gateway' } })
    expect(screen.getAllByRole('link', { name: /Local Agent/ })[0].getAttribute('href')).toBe('/apps/local-1')
    expect(screen.getByText('1.2K tokens')).toBeTruthy()
    expect(screen.getByText('+200%')).toBeTruthy()
    expect(screen.queryByText('50.5T tokens')).toBeNull()
  })

  it('formats large public token totals with three significant digits', () => {
    expect(compactAppTokens('50511607538772')).toBe('50.5T')
    expect(compactAppTokens('4866820600236')).toBe('4.87T')
    expect(compactAppTokens(459000000000)).toBe('459B')
  })
})
