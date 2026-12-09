// @vitest-environment jsdom
import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: object) => ({
    ...options,
    useRouteContext: () => ({ appRankings: [] }),
  }),
  Link: ({
    children,
    hash,
    params: _params,
    search: _search,
    to,
    ...props
  }: React.PropsWithChildren<{
    hash?: string
    params?: unknown
    search?: unknown
    to: string
  }>) => <a href={`${to}${hash ? `#${hash}` : ''}`} {...props}>{children}</a>,
}))
vi.mock('#/components/site-header', () => ({ SiteHeader: () => <header /> }))
vi.mock('#/components/site-footer', () => ({ SiteFooter: () => <footer /> }))
vi.mock('#/lib/auth-client', () => ({
  authClient: { useSession: () => ({ data: null, isPending: false }) },
}))
vi.mock('#/lib/i18n', () => ({
  useI18n: () => ({ locale: 'en', t: (key: string) => key }),
}))
vi.mock('#/lib/locale-discovery', () => ({ createLocaleAlternateLinks: () => [] }))
vi.mock('#/lib/usage', () => ({ listAppRankings: vi.fn() }))

import { openRouterDiscoverySnapshot } from '#/lib/openrouter-discovery-catalog.snapshot'
import { HomePage } from './index'

describe('homepage discovery evidence', () => {
  it('labels catalog counts as non-deployment evidence and links to their sources', () => {
    render(<HomePage />)

    const evidence = screen.getByRole('complementary', { name: 'Catalog count sources' })
    expect(evidence.textContent).toContain('not deployment readiness')
    expect(evidence.textContent).toContain(openRouterDiscoverySnapshot.fetchedAt.slice(0, 10))
    expect(evidence.textContent).toContain('not credentials configured for this deployment')
    expect(screen.getByRole('link', { name: /Inspect model sources/ }).getAttribute('href')).toBe('/models')
    expect(screen.getByRole('link', { name: /Inspect provider catalog/ }).getAttribute('href')).toBe('/providers')
  })
})
