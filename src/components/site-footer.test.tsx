// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SiteFooter } from './site-footer'

vi.mock('#/lib/i18n', () => ({ useI18n: () => ({ locale: 'en', t: (key: string) => key }) }))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}))
afterEach(cleanup)

it('exposes model discovery, collections, developer platform and status from the shared footer', () => {
  render(<SiteFooter />)
  expect(screen.getByRole('link', { name: 'WheelRouter' }).getAttribute('href')).toBe('/')
  expect(screen.getByText(`© ${new Date().getFullYear()} WheelRouter`)).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Discover' }).getAttribute('href')).toBe('/discover')
  expect(screen.getByRole('link', { name: 'Collections' }).getAttribute('href')).toBe('/collections')
  expect(screen.getByRole('link', { name: 'Developer platform' }).getAttribute('href')).toBe('/developers')
  expect(screen.getByRole('link', { name: 'common.status' }).getAttribute('href')).toBe('/status')
})
