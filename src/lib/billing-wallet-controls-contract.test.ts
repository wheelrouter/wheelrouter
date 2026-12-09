import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import {
  checkBillingWalletControlsContract,
  serializeBillingWalletControlsContract,
} from '../../scripts/check-billing-wallet-controls-contract'

describe('billing wallet controls contract checker', () => {
  it('proves amount and low-balance boundaries through the runtime assertion', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    expect(checkBillingWalletControlsContract()).toEqual({
      checksFailed: 0,
      checksPassed: 10,
      checksTotal: 10,
      invariants: [
        { invariant: 'amount_minimum_accepted', passed: true },
        { invariant: 'amount_below_minimum_rejected', passed: true },
        { invariant: 'amount_maximum_accepted', passed: true },
        { invariant: 'amount_above_maximum_rejected', passed: true },
        { invariant: 'amount_exact_cent_accepted', passed: true },
        { invariant: 'amount_fractional_cent_rejected', passed: true },
        { invariant: 'low_balance_minimum_accepted', passed: true },
        { invariant: 'low_balance_below_minimum_rejected', passed: true },
        { invariant: 'low_balance_maximum_accepted', passed: true },
        { invariant: 'low_balance_above_maximum_rejected', passed: true },
      ],
      passed: true,
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('serializes safe aggregate evidence only', () => {
    const serialized = serializeBillingWalletControlsContract(
      checkBillingWalletControlsContract(),
    )
    const json = JSON.stringify(serialized)

    expect(serialized).toMatchObject({
      checks_failed: 0,
      checks_passed: 10,
      checks_total: 10,
      database_operations: 0,
      mode: 'offline',
      network_operations: 0,
      object: 'billing_wallet_controls_contract',
      passed: true,
      stripe_operations: 0,
    })
    expect(json).not.toMatch(/amountMicroUsd|lowBalanceAlertMicroUsd|process\.env/i)
    expect(json).not.toMatch(/secret|password|token|stripe[_-]?key/i)
  })

  it('runs directly as a successful offline CLI with one JSON document', () => {
    const output = execFileSync(
      process.execPath,
      [
        resolve('node_modules/tsx/dist/cli.mjs'),
        resolve('scripts/check-billing-wallet-controls-contract.ts'),
      ],
      { encoding: 'utf8' },
    )
    const lines = output.trim().split('\n')
    const parsed = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>

    expect(lines).toHaveLength(1)
    expect(parsed).toMatchObject({
      checks_failed: 0,
      checks_passed: 10,
      checks_total: 10,
      database_operations: 0,
      mode: 'offline',
      network_operations: 0,
      object: 'billing_wallet_controls_contract',
      passed: true,
      stripe_operations: 0,
    })
  })
})
