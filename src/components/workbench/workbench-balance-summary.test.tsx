// @vitest-environment jsdom
import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, hash, search: _search, to, ...props }: React.PropsWithChildren<{ hash?: string; search?: unknown; to: string }>) => (
    <a href={`${to}${hash ? `#${hash}` : ''}`} {...props}>{children}</a>
  ),
}))
vi.mock('#/lib/i18n', () => ({
  useI18n: () => ({
    t: (key: string) => ({
      'workbench.balance.addCredits': 'Add credits',
      'workbench.balance.autoTopUp': 'Auto Top-Up',
      'workbench.balance.autoTopUpAmount': 'Top-up amount',
      'workbench.balance.autoTopUpNeedsAttention': 'Needs attention',
      'workbench.balance.autoTopUpOff': 'Off',
      'workbench.balance.autoTopUpReady': 'Ready',
      'workbench.balance.eyebrow': 'Available balance',
      'workbench.balance.healthy': 'Balance healthy',
      'workbench.balance.healthyBody': 'Balance is ready.',
      'workbench.balance.low': 'Low balance',
      'workbench.balance.lowBody': 'Add credits before production traffic.',
      'workbench.balance.manage': 'Manage billing',
      'workbench.balance.recoveryBody': 'Auto Top-Up needs attention.',
      'workbench.balance.threshold': 'Alert threshold',
    })[key] ?? key,
  }),
}))

import { WorkbenchBalanceSummary } from './workbench-balance-summary'

afterEach(cleanup)

const readyWallet = {
  autoTopUpAmountMicroUsd: 10_000_000,
  autoTopUpEnabled: true,
  autoTopUpRecoveryRequired: false,
  balanceMicroUsd: 5_000_000,
  isLowBalance: false,
  lowBalanceAlertMicroUsd: 1_000_000,
}

describe('WorkbenchBalanceSummary', () => {
  it('shows a healthy wallet and read-only Auto Top-Up state', () => {
    render(<WorkbenchBalanceSummary wallet={readyWallet} />)

    expect(screen.getByRole('heading', { name: '$5.0000' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Balance healthy')
    expect(screen.getByText('$1.0000')).toBeTruthy()
    expect(screen.getByText('Ready')).toBeTruthy()
    expect(screen.getByText('$10.0000')).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Manage billing' }).getAttribute('href'),
    ).toBe('/billing#budget-controls')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('directs a low-balance user to the existing top-up recovery section', () => {
    render(
      <WorkbenchBalanceSummary
        wallet={{
          ...readyWallet,
          autoTopUpEnabled: false,
          autoTopUpRecoveryRequired: true,
          balanceMicroUsd: 500_000,
          isLowBalance: true,
        }}
      />,
    )

    expect(screen.getByRole('status').textContent).toBe('Low balance')
    expect(screen.getByText('Off')).toBeTruthy()
    expect(screen.queryByText('$10.0000')).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Add credits' }).getAttribute('href'),
    ).toBe('/billing#top-up-credits')
  })

  it('surfaces an enabled Auto Top-Up configuration that needs recovery', () => {
    render(
      <WorkbenchBalanceSummary
        wallet={{ ...readyWallet, autoTopUpRecoveryRequired: true }}
      />,
    )

    expect(screen.getByText('Needs attention')).toBeTruthy()
    expect(screen.getByText('Auto Top-Up needs attention.')).toBeTruthy()
  })
})
